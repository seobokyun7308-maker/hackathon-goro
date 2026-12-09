import { gunzipSync, gzipSync } from "node:zlib";
import { prisma } from "./prisma";

// 시스템 백업(PostgreSQL): 모든 업무 표를 JSON으로 묶어 gzip으로 압축해 backups 표에 저장합니다.
// - 제외: 로그인 세션(sessions), 첨부파일 본문(blobs), 백업 자체(backups), 마이그레이션 기록
// - 복구: 현재 상태를 먼저 자동 백업한 뒤, 한 트랜잭션 안에서 표를 비우고 백업 내용을 다시 넣습니다. 실패하면 원래대로 유지됩니다.
// Supabase 자체 백업(대시보드 → Database → Backups)과 함께 쓰세요.

const SKIP = new Set(["sessions", "blobs", "backups", "_prisma_migrations"]);
type Snapshot = { version: 1; at: string; tables: { name: string; columns: string[]; rows: unknown[] }[] };

const q = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** 업무 표 목록을 외래키 순서(참조되는 표 먼저)로 돌려줍니다. */
async function tableOrder(db: Pick<typeof prisma, "$queryRawUnsafe"> = prisma) {
  const tables = (await db.$queryRawUnsafe<{ name: string }[]>(
    `SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`,
  )).map((t) => t.name).filter((n) => !SKIP.has(n));
  const fks = await db.$queryRawUnsafe<{ child: string; parent: string }[]>(
    `SELECT c.conrelid::regclass::text AS child, c.confrelid::regclass::text AS parent FROM pg_constraint c
     JOIN pg_namespace n ON n.oid = c.connamespace WHERE c.contype = 'f' AND n.nspname = 'public'`,
  );
  const strip = (s: string) => s.replace(/^public\./, "").replace(/^"(.*)"$/, "$1");
  const deps = new Map(tables.map((t) => [t, new Set<string>()]));
  for (const f of fks) { const c = strip(f.child), p = strip(f.parent); if (c !== p && deps.has(c) && deps.has(p)) deps.get(c)!.add(p); }
  const out: string[] = [], seen = new Set<string>();
  const visit = (t: string) => { if (seen.has(t)) return; seen.add(t); for (const p of deps.get(t) ?? []) visit(p); out.push(t); };
  tables.forEach(visit);
  return out;
}

async function columnsOf(db: Pick<typeof prisma, "$queryRawUnsafe">, name: string) {
  return (await db.$queryRawUnsafe<{ c: string }[]>(
    `SELECT column_name AS c FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`, name,
  )).map((r) => r.c);
}

export async function listBackups() {
  return prisma.backup.findMany({ select: { id: true, kind: true, size: true, tables: true, rows: true, userName: true, createdAt: true }, orderBy: { id: "desc" }, take: 50 });
}

export async function createBackup(kind: "manual" | "before-restore", userName?: string) {
  const snap: Snapshot = { version: 1, at: new Date().toISOString(), tables: [] };
  for (const name of await tableOrder()) {
    const columns = await columnsOf(prisma, name);
    const [{ rows }] = await prisma.$queryRawUnsafe<{ rows: unknown[] }[]>(`SELECT COALESCE(json_agg(t), '[]'::json) AS rows FROM ${q(name)} t`);
    snap.tables.push({ name, columns, rows });
  }
  const data = gzipSync(JSON.stringify(snap));
  const b = await prisma.backup.create({
    data: { kind, data, size: data.byteLength, tables: snap.tables.length, rows: snap.tables.reduce((s, t) => s + t.rows.length, 0), userName: userName ?? null },
  });
  return b;
}

export async function backupFile(id: number) {
  const b = await prisma.backup.findUnique({ where: { id } });
  if (!b) return null;
  const stamp = new Date(+b.createdAt + 9 * 36e5).toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  return { name: `goro-backup-${b.kind}-${stamp}.json.gz`, data: new Uint8Array(b.data) };
}

/** 현재 DB를 먼저 백업한 뒤, 선택한 백업의 모든 표를 한 번에 되돌립니다. 실패하면 원래대로 유지됩니다. */
export async function restoreBackup(id: number, userName?: string) {
  const b = await prisma.backup.findUnique({ where: { id } });
  if (!b) throw new Error("백업을 찾을 수 없습니다.");
  const snap = JSON.parse(gunzipSync(b.data).toString("utf8")) as Snapshot;
  const order = await tableOrder();
  const byName = new Map(snap.tables.map((t) => [t.name, t]));
  for (const name of order) {
    const t = byName.get(name);
    if (!t || JSON.stringify(t.columns) !== JSON.stringify(await columnsOf(prisma, name)))
      throw new Error("백업의 데이터 구조가 현재 프로그램과 달라 복구할 수 없습니다.");
  }
  if (snap.tables.length !== order.length) throw new Error("백업의 데이터 구조가 현재 프로그램과 달라 복구할 수 없습니다.");
  await createBackup("before-restore", userName);
  await prisma.$transaction(async (tx) => {
    // 세션까지 함께 비웁니다(복구 후 모두 다시 로그인).
    await tx.$executeRawUnsafe(`TRUNCATE ${[...order, "sessions"].map(q).join(", ")} RESTART IDENTITY CASCADE`);
    for (const name of order) {
      const rows = byName.get(name)!.rows;
      for (let i = 0; i < rows.length; i += 2000) {
        await tx.$executeRawUnsafe(`INSERT INTO ${q(name)} SELECT * FROM json_populate_recordset(NULL::${q(name)}, $1::json)`, JSON.stringify(rows.slice(i, i + 2000)));
      }
      // 자동 번호(id)를 복구한 마지막 번호 다음부터 이어지게 맞춥니다.
      const cols = byName.get(name)!.columns;
      if (cols.includes("id")) {
        const [{ seq }] = await tx.$queryRawUnsafe<{ seq: string | null }[]>(`SELECT pg_get_serial_sequence($1, 'id') AS seq`, q(name));
        if (seq) await tx.$executeRawUnsafe(`SELECT setval($1, COALESCE((SELECT MAX(id) FROM ${q(name)}), 0) + 1, false)`, seq);
      }
    }
  }, { timeout: 120_000, maxWait: 15_000 });
}

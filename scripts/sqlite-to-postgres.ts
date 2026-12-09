// 이 PC의 예전 SQLite 데이터(%LOCALAPPDATA%\hackathon-goro\app.db)와 첨부파일을 Supabase(PostgreSQL)로 옮깁니다. 한 번만 실행합니다.
//
//   1) npx prisma migrate deploy          ← Supabase에 표 만들기(.env의 DIRECT_URL)
//   2) npx tsx scripts/sqlite-to-postgres.ts          ← 확인만(옮길 건수 출력, 아무것도 쓰지 않음)
//   3) npx tsx scripts/sqlite-to-postgres.ts --apply  ← 실제로 옮기기
//
// - 대상 DB에 이미 업무 데이터가 있으면 덮어쓰지 않고 멈춥니다.
// - 원본 SQLite 파일과 첨부파일 폴더는 읽기만 하고 바꾸지 않습니다.
// - 로그인 세션·SQLite 백업 파일은 옮기지 않습니다(옮긴 뒤 다시 로그인).
// - 원본 경로는 GORO_DATA_DIR로 바꿀 수 있습니다.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { Client } from "pg";

if (existsSync(".env")) process.loadEnvFile(".env");
const APPLY = process.argv.includes("--apply");
const DATA_DIR = process.env.GORO_DATA_DIR ?? path.join(process.env.LOCALAPPDATA ?? path.join(homedir(), ".local", "share"), "hackathon-goro");
const SQLITE = path.join(DATA_DIR, "app.db");
const SKIP = new Set(["sessions", "_prisma_migrations", "blobs", "backups"]);

async function main() {
  if (!existsSync(SQLITE)) throw new Error(`SQLite 파일이 없습니다: ${SQLITE}`);
  const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error(".env에 DIRECT_URL(또는 DATABASE_URL)이 없습니다.");
  const src = new Database(SQLITE, { readonly: true, fileMustExist: true });
  const pg = new Client({ connectionString: url.replace(/[?&]pgbouncer=true/, "") });
  await pg.connect();
  try {
    const pgTables = (await pg.query<{ name: string }>(`SELECT table_name AS name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'`)).rows.map((r) => r.name);
    if (!pgTables.includes("clients")) throw new Error("대상 DB에 표가 없습니다. 먼저 'npx prisma migrate deploy'를 실행해 주세요.");
    const srcTables = (src.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`).all() as { name: string }[]).map((r) => r.name).filter((n) => !SKIP.has(n));
    const missing = srcTables.filter((t) => !pgTables.includes(t));
    if (missing.length) throw new Error(`대상 DB에 없는 표: ${missing.join(", ")}`);

    // 외래키 순서(참조되는 표 먼저)
    const fks = (await pg.query<{ child: string; parent: string }>(`SELECT c.conrelid::regclass::text AS child, c.confrelid::regclass::text AS parent FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE c.contype='f' AND n.nspname='public'`)).rows;
    const strip = (s: string) => s.replace(/^public\./, "").replace(/^"(.*)"$/, "$1");
    const order: string[] = [], seen = new Set<string>();
    const visit = (t: string) => { if (seen.has(t)) return; seen.add(t); for (const f of fks) if (strip(f.child) === t && strip(f.parent) !== t && srcTables.includes(strip(f.parent))) visit(strip(f.parent)); order.push(t); };
    srcTables.sort().forEach(visit);

    // 이미 데이터가 있으면 멈춤
    const filled: string[] = [];
    for (const t of order) { const n = Number((await pg.query(`SELECT COUNT(*) AS n FROM "${t}"`)).rows[0].n); if (n) filled.push(`${t}(${n})`); }
    if (filled.length) throw new Error(`대상 DB에 이미 데이터가 있어 멈춥니다: ${filled.join(", ")}`);

    const plan: { table: string; hasId: boolean; rows: Record<string, unknown>[] }[] = [];
    for (const t of order) {
      const cols = (await pg.query<{ c: string; type: string }>(`SELECT column_name AS c, data_type AS type FROM information_schema.columns WHERE table_schema='public' AND table_name=$1`, [t])).rows;
      const type = new Map(cols.map((c) => [c.c, c.type]));
      const rows = (src.prepare(`SELECT * FROM "${t}"`).all() as Record<string, unknown>[]).map((r) => {
        const o: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(r)) {
          const ty = type.get(k);
          if (!ty) throw new Error(`${t}.${k} 열이 대상 DB에 없습니다.`);
          if (v === null || v === undefined) o[k] = null;
          else if (ty === "boolean") o[k] = v === 1 || v === true || v === "1" || v === "true";
          else if (ty.startsWith("timestamp")) o[k] = typeof v === "number" ? new Date(v).toISOString() : new Date(String(v)).toISOString();
          else o[k] = v;
        }
        return o;
      });
      plan.push({ table: t, hasId: type.has("id"), rows });
    }

    // 첨부파일·엑셀 원본 → blobs
    const blobs: { id: string; data: Buffer }[] = [];
    const lost: string[] = [];
    const files = plan.find((p) => p.table === "client_files")?.rows ?? [];
    for (const f of files) {
      const p = path.join(DATA_DIR, "files", String(f.storedAs));
      if (existsSync(p)) blobs.push({ id: String(f.storedAs), data: readFileSync(p) }); else lost.push(`첨부 ${f.fileName}`);
    }
    for (const l of plan.find((p) => p.table === "excel_import_logs")?.rows ?? []) {
      const p = String(l.storedAs);
      const id = path.basename(p);
      if (/^[0-9a-f-]{36}\.xlsx$/.test(id) && existsSync(p)) { blobs.push({ id, data: readFileSync(p) }); l.storedAs = id; }
      else l.storedAs = `missing-${l.id}`; // 반영 끝난 업로드는 원본이 없어도 이력 조회에 문제없음
    }

    console.log(`원본: ${SQLITE}`);
    for (const p of plan) console.log(`  ${p.table.padEnd(24)} ${p.rows.length}행`);
    console.log(`  파일 본문(blobs)          ${blobs.length}개 (${Math.round(blobs.reduce((s, b) => s + b.data.byteLength, 0) / 1024)} KB)`);
    if (lost.length) console.log(`  ⚠ 원본 파일이 없어 옮기지 못함: ${lost.join(", ")}`);
    if (!APPLY) { console.log("\n확인만 했습니다. 실제로 옮기려면 --apply를 붙여 다시 실행하세요."); return; }

    await pg.query("BEGIN");
    try {
      for (const p of plan) {
        for (let i = 0; i < p.rows.length; i += 1000)
          await pg.query(`INSERT INTO "${p.table}" SELECT * FROM json_populate_recordset(NULL::"${p.table}", $1::json)`, [JSON.stringify(p.rows.slice(i, i + 1000))]);
        // id 열이 없는 표(즐겨찾기·설정 등)에서 오류가 나면 트랜잭션 전체가 중단되므로 먼저 확인합니다.
        const seq = p.hasId ? (await pg.query(`SELECT pg_get_serial_sequence($1, 'id') AS s`, [`"${p.table}"`])).rows[0]?.s : null;
        if (seq) await pg.query(`SELECT setval($1, COALESCE((SELECT MAX(id) FROM "${p.table}"), 0) + 1, false)`, [seq]);
      }
      for (const b of blobs) await pg.query(`INSERT INTO blobs (id, data, size) VALUES ($1, $2, $3)`, [b.id, b.data, b.data.byteLength]);
      // 검증: 건수 비교
      for (const p of plan) {
        const n = Number((await pg.query(`SELECT COUNT(*) AS n FROM "${p.table}"`)).rows[0].n);
        if (n !== p.rows.length) throw new Error(`${p.table} 건수 불일치: 원본 ${p.rows.length}, 대상 ${n}`);
      }
      await pg.query("COMMIT");
      console.log("\n✓ 옮기기 완료. 이제 화면에서 기존 아이디로 다시 로그인하세요.");
    } catch (e) {
      await pg.query("ROLLBACK");
      throw e;
    }
  } finally {
    src.close();
    await pg.end();
  }
}

main().catch((e) => { console.error("✗", e instanceof Error ? e.message : e); process.exit(1); });

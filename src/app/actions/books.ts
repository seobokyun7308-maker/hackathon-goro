"use server";
import { AppError, date, run, str } from "@/lib/action";
import { audit, changes } from "@/lib/audit";
import { computeFs, FS_INPUTS, fsFromJournal, groupOf, parseAmount, won, type FsData } from "@/lib/books";
import { prisma } from "@/lib/prisma";

const MAX_LINES = 100;

/** 폼의 줄 목록(account/debit/credit/partner/desc 반복)을 검증해 꺼냅니다. */
function readLines(fd: FormData) {
  const all = (k: string) => fd.getAll(k).map((v) => (typeof v === "string" ? v.trim() : ""));
  const acc = all("account"), dr = all("debit"), cr = all("credit"), pa = all("partner"), de = all("desc");
  const lines: { seq: number; account: string; debit: number; credit: number; partner: string | null; desc: string | null }[] = [];
  acc.forEach((account, i) => {
    const n = i + 1;
    if (!account && !dr[i] && !cr[i] && !pa[i] && !de[i]) return; // 빈 줄은 건너뜀
    if (!account) throw new AppError(`${n}번째 줄: 계정과목을 입력해 주세요.`);
    if (!groupOf(account)) throw new AppError(`${n}번째 줄: '${account}'은(는) 등록된 계정과목이 아닙니다. 목록에서 골라 주세요.`);
    const d = parseAmount(dr[i]), c = parseAmount(cr[i]);
    if (d === null || c === null) throw new AppError(`${n}번째 줄: 금액은 숫자로 입력해 주세요.`);
    if (d < 0 || c < 0) throw new AppError(`${n}번째 줄: 금액은 0보다 커야 합니다. 반대쪽(차변↔대변)에 입력해 주세요.`);
    if ((d > 0) === (c > 0)) throw new AppError(`${n}번째 줄: 차변과 대변 중 한쪽에만 금액을 입력해 주세요.`);
    lines.push({ seq: lines.length + 1, account, debit: d, credit: c, partner: pa[i]?.slice(0, 100) || null, desc: de[i]?.slice(0, 300) || null });
  });
  if (lines.length < 2) throw new AppError("분개는 최소 2줄(차변·대변)이 필요합니다.");
  if (lines.length > MAX_LINES) throw new AppError(`한 전표는 ${MAX_LINES}줄까지 입력할 수 있습니다.`);
  const sd = lines.reduce((a, l) => a + l.debit, 0), sc = lines.reduce((a, l) => a + l.credit, 0);
  if (sd !== sc) throw new AppError(`차변 합계(${won(sd)})와 대변 합계(${won(sc)})가 ${won(Math.abs(sd - sc))}원 차이 납니다.`);
  if (!Number.isSafeInteger(sd)) throw new AppError("금액이 너무 큽니다.");
  return { lines, total: sd };
}

export async function saveEntry(id: number | null, fd: FormData) {
  return run("books.edit", async (u) => {
    const d = date(fd, "date", "전표");
    if (!d) throw new AppError("전표 일자를 입력해 주세요.");
    const memo = str(fd, "memo", 300);
    const { lines, total } = readLines(fd);
    await prisma.$transaction(async (tx) => {
      if (id) {
        const old = await tx.journalEntry.findUniqueOrThrow({ where: { id }, include: { lines: { orderBy: { seq: "asc" } } } });
        await tx.journalLine.deleteMany({ where: { entryId: id } });
        await tx.journalEntry.update({ where: { id }, data: { date: d, memo, lines: { create: lines } } });
        const brief = (ls: { account: string; debit: number; credit: number }[]) => ls.map((l) => `${l.debit ? "(차)" : "(대)"}${l.account} ${won(l.debit || l.credit)}`).join(", ");
        const diff = changes({ date: old.date, memo: old.memo, lines: brief(old.lines) }, { date: d, memo, lines: brief(lines) });
        await audit(u.name, "수정", "journal", `분개 ${d} ${won(total)}원`, { entityId: id, clientId: old.clientId, detail: diff, tx });
      } else {
        const clientId = Number(fd.get("clientId"));
        if (!clientId || !(await tx.client.count({ where: { id: clientId, deletedAt: null } }))) throw new AppError("거래처를 선택해 주세요.");
        const e = await tx.journalEntry.create({ data: { clientId, date: d, memo, userId: u.id, lines: { create: lines } } });
        await audit(u.name, "등록", "journal", `분개 ${d} ${won(total)}원${memo ? ` ${memo}` : ""}`, { entityId: e.id, clientId, tx });
      }
    });
    return { ok: true, message: "저장했습니다." };
  });
}

export async function deleteEntry(id: number) {
  return run("books.edit", async (u) => {
    const e = await prisma.journalEntry.delete({ where: { id }, include: { lines: true } });
    const total = e.lines.reduce((a, l) => a + l.debit, 0);
    await audit(u.name, "삭제", "journal", `분개 ${e.date} ${won(total)}원`, { entityId: id, clientId: e.clientId, detail: { memo: e.memo, lines: e.lines.map(({ account, debit, credit, partner, desc }) => ({ account, debit, credit, partner, desc })) } });
  });
}

// ── 재무제표 ──
const validYear = (y: number) => {
  if (!Number.isInteger(y) || y < 2000 || y > 2100) throw new AppError("연도가 올바르지 않습니다.");
  return y;
};

async function upsertStatement(userId: number, userName: string, clientId: number, year: number, data: FsData, source: string, note: string | null) {
  const old = await prisma.financialStatement.findUnique({ where: { clientId_year: { clientId, year } } });
  const json = JSON.stringify(data);
  const s = await prisma.financialStatement.upsert({
    where: { clientId_year: { clientId, year } },
    create: { clientId, year, data: json, source, note, userId },
    update: { data: json, source, note, userId },
  });
  const before = old ? (JSON.parse(old.data) as Partial<FsData>) : {};
  const label = Object.fromEntries(FS_INPUTS.map(([k, l]) => [k, l.replace(/[└\s]/g, "")]));
  const diff = changes(before, data).map((x) => ({ ...x, field: label[x.field] ?? x.field }));
  await audit(userName, old ? "수정" : "등록", "statement", `${year}년 재무제표 (${source})`, { entityId: s.id, clientId, detail: diff });
}

export async function saveStatement(clientId: number, fd: FormData) {
  return run("books.edit", async (u) => {
    const year = validYear(Number(fd.get("year")));
    if (!(await prisma.client.count({ where: { id: clientId, deletedAt: null } }))) throw new AppError("거래처를 찾을 수 없습니다.");
    const data = {} as FsData;
    for (const [k, label] of FS_INPUTS) {
      const v = parseAmount(fd.get(k));
      if (v === null) throw new AppError(`${label.replace(/[└\s]/g, "")}: 숫자로 입력해 주세요.`);
      data[k] = v;
    }
    const f = computeFs(data);
    if (f.totalAssets === 0 && f.sales === 0 && f.totalLiab === 0) throw new AppError("금액을 하나 이상 입력해 주세요.");
    await upsertStatement(u.id, u.name, clientId, year, data, "직접입력", str(fd, "note", 500));
    return { ok: true, message: `${year}년 재무제표를 저장했습니다.` };
  });
}

/** 분개장에 입력된 전표로 해당 연도 재무제표를 만듭니다. */
export async function statementFromJournal(clientId: number, fd: FormData) {
  return run("books.edit", async (u) => {
    const year = validYear(Number(fd.get("year")));
    const lines = await prisma.journalLine.findMany({
      where: { entry: { clientId, date: { lte: `${year}-12-31` } } },
      select: { account: true, debit: true, credit: true, entry: { select: { date: true } } },
    });
    const inYear = lines.filter((l) => l.entry.date >= `${year}-01-01`).length;
    if (!inYear) throw new AppError(`${year}년 분개가 없습니다. 분개장에서 먼저 전표를 입력해 주세요.`);
    const data = fsFromJournal(lines.map((l) => ({ account: l.account, debit: l.debit, credit: l.credit, date: l.entry.date })), year);
    await upsertStatement(u.id, u.name, clientId, year, data, "분개장 집계", `분개 ${lines.length}줄 집계 (${year}-12-31까지 누적)`);
    return { ok: true, message: `${year}년 분개 ${inYear}줄로 재무제표를 만들었습니다.` };
  });
}

/** 엑셀 불러오기 미리보기에서 고른 연도를 저장합니다. */
const IMPORT_SOURCES = ["엑셀", "PDF", "이미지"] as const;

export async function importStatements(clientId: number, items: { year: number; data: Record<string, unknown> }[], fileName: string, source: string = "엑셀") {
  return run("books.edit", async (u) => {
    if (!Array.isArray(items) || !items.length) throw new AppError("저장할 연도를 골라 주세요.");
    if (items.length > 10) throw new AppError("한 번에 10개 연도까지 저장할 수 있습니다.");
    if (!(await prisma.client.count({ where: { id: clientId, deletedAt: null } }))) throw new AppError("거래처를 찾을 수 없습니다.");
    const clean = items.map((it) => {
      const year = validYear(Number(it.year));
      const data = {} as FsData;
      for (const [k] of FS_INPUTS) {
        const v = it.data?.[k] ?? 0;
        if (typeof v !== "number" || !Number.isSafeInteger(v)) throw new AppError(`${year}년 금액이 올바르지 않습니다.`);
        data[k] = v;
      }
      return { year, data };
    });
    if (new Set(clean.map((c) => c.year)).size !== clean.length) throw new AppError("같은 연도가 두 번 들어 있습니다.");
    if (!(IMPORT_SOURCES as readonly string[]).includes(source)) throw new AppError("불러온 파일 종류가 올바르지 않습니다.");
    const note = `${source} 불러오기: ${String(fileName ?? "").slice(0, 150)}`;
    for (const c of clean) await upsertStatement(u.id, u.name, clientId, c.year, c.data, source, note);
    return { ok: true, message: `${clean.map((c) => c.year).join(", ")}년 재무제표를 저장했습니다.` };
  });
}

export async function deleteStatement(id: number) {
  return run("books.edit", async (u) => {
    const s = await prisma.financialStatement.delete({ where: { id } });
    await audit(u.name, "삭제", "statement", `${s.year}년 재무제표`, { entityId: id, clientId: s.clientId, detail: JSON.parse(s.data) });
  });
}

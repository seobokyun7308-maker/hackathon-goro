import type { Prisma } from "@/generated/prisma/client";
import { addDays, CLOSED, digits, DONE, isLate, TAX_TYPES, textMatch, today, validBiz, type TaxType } from "./const";
import { prisma } from "./prisma";

export const getStaff = () => prisma.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
export const getClientOptions = () =>
  prisma.client.findMany({ where: { deletedAt: null }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } });
export async function getSoonDays() {
  return Number((await prisma.setting.findUnique({ where: { key: "soonDays" } }))?.value) || 7;
}

type F = { taxType: string; status: string; dueDate: string | null };
/** 세목별 현재 상태: 안 끝난 것 중 가장 급한 신고, 없으면 가장 최근 신고 */
export function currentStatus<T extends F>(filings: T[]) {
  const r: Partial<Record<TaxType, T>> = {};
  for (const t of TAX_TYPES) {
    const list = filings.filter((f) => f.taxType === t).sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));
    const x = list.find((f) => !CLOSED.includes(f.status)) ?? list.at(-1);
    if (x) r[t] = x;
  }
  return r;
}
const shown = (f?: F) => (f ? (isLate(f) ? "지연" : f.status) : null);

export async function getClientRows(userId: number) {
  const list = await prisma.client.findMany({
    where: { deletedAt: null }, orderBy: { name: "asc" },
    include: {
      assignment: { include: { user: { select: { id: true, name: true } } } },
      filings: { select: { taxType: true, status: true, dueDate: true } },
      consultations: { where: { deletedAt: null }, orderBy: { date: "desc" }, take: 1, select: { date: true, content: true } },
      notes: { select: { title: true, level: true } },
      contacts: { select: { name: true, phone: true } },
      favorites: { where: { userId } }, recents: { where: { userId } },
    },
  });
  const order = ["긴급", "중요", "일반"];
  return list.map((c) => {
    const cur = currentStatus(c.filings);
    const note = [...c.notes].sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level))[0];
    return {
      id: c.id, code: c.code, name: c.name, bizNo: c.bizNo, ceo: c.ceo, entity: c.entity, taxKind: c.taxKind, phone: c.phone, mobile: c.mobile,
      address: c.address, bizItem: c.bizItem, contactName: c.contactName, status: c.status, bookkeeping: c.bookkeeping,
      contacts: c.contacts.map((x) => `${x.name} ${digits(x.phone)}`).join(" ") + " " + digits(c.contactPhone),
      staff: c.assignment?.user.name ?? null, staffId: c.assignment?.userId ?? null,
      st: Object.fromEntries(TAX_TYPES.map((t) => [t, shown(cur[t])])) as Record<TaxType, string | null>,
      lastConsult: c.consultations[0]?.date ?? null, lastConsultText: c.consultations[0]?.content ?? null,
      noteCount: c.notes.length, note: note ?? null, fav: c.favorites.length > 0, viewedAt: c.recents[0]?.viewedAt.getTime() ?? 0,
      dup: !!c.bizNo && !c.bizNoKey,
    };
  });
}
export type ClientRow = Awaited<ReturnType<typeof getClientRows>>[number];

// ── 신고 목록 ──
export type FilingQuery = Partial<Record<"type" | "year" | "status" | "group" | "assignee" | "q" | "due" | "from" | "to", string>>;
/** 주소창 검색조건(문자열)에서 허용된 값만 꺼냅니다. */
export function filingQuery(sp: Record<string, string | string[] | undefined>): FilingQuery {
  const r: FilingQuery = {};
  for (const k of ["type", "year", "status", "group", "assignee", "q", "due", "from", "to"] as const) {
    const v = sp[k];
    if (typeof v === "string" && v) r[k] = v.slice(0, 100);
  }
  return r;
}
export async function getFilings(q: FilingQuery, clientId?: number) {
  const where: Prisma.TaxFilingWhereInput = { client: { deletedAt: null }, clientId };
  if (q.type) where.taxType = q.type;
  if (Number(q.year)) where.year = Number(q.year);
  if (q.status) where.status = q.status;
  if (q.assignee) where.assigneeId = q.assignee === "none" ? null : Number(q.assignee) || -1;
  const and: Prisma.TaxFilingWhereInput[] = [];
  if (q.due) and.push({ dueDate: { startsWith: q.due } });
  if (q.from) and.push({ dueDate: { gte: q.from } });
  if (q.to) and.push({ dueDate: { lte: q.to } });
  where.AND = and;
  const t = today();
  const soon = q.group === "soon" ? addDays(t, await getSoonDays()) : "";
  const list = await prisma.taxFiling.findMany({
    where, orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    include: { client: { select: { name: true, bizNo: true, code: true, ceo: true } }, assignee: { select: { name: true } } },
  });
  return list.filter((f) => {
    const open = !CLOSED.includes(f.status);
    if (q.group === "target" && f.status === "해당없음") return false;
    if (q.group === "done" && !DONE.includes(f.status)) return false;
    if (q.group === "undone" && !open) return false;
    if (q.group === "late" && !isLate(f, t)) return false;
    if (q.group === "soon" && !(open && f.dueDate && f.dueDate >= t && f.dueDate <= soon)) return false;
    if (q.q) {
      const d = digits(q.q);
      if (!textMatch(f.client.name, q.q) && !textMatch(f.client.ceo, q.q) && !(d && f.client.bizNo?.includes(d))) return false;
    }
    return true;
  }).map((f) => ({
    id: f.id, clientId: f.clientId, client: f.client.name, code: f.client.code, bizNo: f.client.bizNo, taxType: f.taxType as TaxType, year: f.year, period: f.period, kind: f.kind,
    dueDate: f.dueDate, internalDue: f.internalDue, filedDate: f.filedDate, status: f.status, assigneeId: f.assigneeId, assignee: f.assignee?.name ?? null, note: f.note, late: isLate(f, t),
  }));
}
export type FilingRow = Awaited<ReturnType<typeof getFilings>>[number];

export function stats(rows: FilingRow[]) {
  const target = rows.filter((f) => f.status !== "해당없음");
  const n = (s: string) => target.filter((f) => f.status === s).length;
  const done = target.filter((f) => DONE.includes(f.status)).length;
  return {
    target: target.length, clients: new Set(target.map((f) => f.clientId)).size, collect: n("자료수집중"), work: n("작업중"), review: n("검토중"),
    filed: n("신고완료"), submitted: n("제출완료"), done, undone: target.length - done, late: target.filter((f) => f.late).length,
    rate: target.length ? Math.round((done / target.length) * 1000) / 10 : 0,
  };
}

/** 머리글 알림 수 */
export async function getAlerts() {
  const [late, soon, follow] = await Promise.all([
    getFilings({ group: "late" }), getFilings({ group: "soon" }),
    prisma.consultation.findMany({
      where: { deletedAt: null, client: { deletedAt: null }, status: { not: "처리완료" }, nextDate: { not: null, lte: addDays(today(), await getSoonDays()) } },
      include: { client: { select: { id: true, name: true } } }, orderBy: { nextDate: "asc" },
    }),
  ]);
  return { late, soon, follow };
}

/** 거래처 데이터 검증 */
export async function validateClients() {
  const list = await prisma.client.findMany({ where: { deletedAt: null }, orderBy: { code: "asc" } });
  const by = new Map<string, typeof list>();
  for (const c of list) if (c.bizNo) by.set(c.bizNo, [...(by.get(c.bizNo) ?? []), c]);
  const mid = (b: string | null) => Number(b?.slice(3, 5));
  return {
    total: list.length,
    dup: [...by.values()].filter((g) => g.length > 1),
    noBiz: list.filter((c) => !c.bizNo),
    badBiz: list.filter((c) => c.bizNo && !validBiz(c.bizNo)),
    entity: list.filter((c) => c.bizNo && c.entity === "개인" && mid(c.bizNo) >= 81 && mid(c.bizNo) <= 88),
    noTaxKind: list.filter((c) => !c.taxKind),
    noPhone: list.filter((c) => !c.phone && !c.mobile && !c.contactPhone),
    noCeo: list.filter((c) => !c.ceo),
  };
}

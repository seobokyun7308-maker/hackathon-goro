import type { Prisma } from "@/generated/prisma/client";
import { audit } from "./audit";
import { digits, isTaxType, KINDS, PERIODS, STATUSES, suggestDue, TAX, TAX_TYPES, validBiz, type TaxType } from "./const";
import { normDate, normPhone, type Table } from "./excel";
import { fieldLabel, type Mapping, type Target } from "./fields";
import { prisma } from "./prisma";

export type Kind = "NEW" | "UPDATE" | "SAME" | "DUPLICATE" | "REVIEW" | "ERROR";
export type Diff = { field: string; from: string | null; to: string };
type Detail = { rowNo: number; kind: Kind; label: string; message?: string; data: string; diff: string; targetId?: number };
type Rec = Record<string, string>;
type More = { diff?: Diff[]; targetId?: number };

function read(t: Table, m: Mapping) {
  return t.rows.map(({ rowNo, cells }) => ({
    rowNo,
    rec: Object.fromEntries(Object.entries(m).map(([f, i]) => [f, (cells[i] ?? "").trim()]).filter(([, v]) => v)) as Rec,
  }));
}

function cleanClient(r: Rec): { data: Rec; warn: string[]; error?: string } {
  const d = { ...r }, warn: string[] = [];
  for (const k of ["phone", "mobile", "fax", "contactPhone"]) if (d[k]) d[k] = normPhone(d[k]);
  for (const k of ["openDate", "closeDate"]) if (d[k]) {
    const v = normDate(d[k]);
    if (v === null) { warn.push(`${fieldLabel(k)} 형식을 알 수 없어 제외`); delete d[k]; } else d[k] = v;
  }
  if (d.entity) d.entity = /법인/.test(d.entity) ? "법인" : /개인/.test(d.entity) ? "개인" : "";
  if (d.taxKind) d.taxKind = /간이/.test(d.taxKind) ? "간이과세" : /면세/.test(d.taxKind) ? "면세" : /일반/.test(d.taxKind) ? "일반과세" : "";
  if (d.corpNo && d.entity === "개인") delete d.corpNo;
  let error: string | undefined;
  if (d.bizNo) {
    d.bizNo = digits(d.bizNo);
    if (d.bizNo.length !== 10) error = "사업자등록번호가 10자리가 아닙니다";
    else if (!validBiz(d.bizNo)) warn.push("사업자등록번호 검증번호가 맞지 않음");
  }
  for (const k of Object.keys(d)) if (!d[k]) delete d[k];
  return { data: d, warn, error };
}

export async function previewClients(t: Table, m: Mapping): Promise<Detail[]> {
  // 삭제된 거래처의 코드는 비워 두므로 살아 있는 거래처만 비교합니다.
  const all = await prisma.client.findMany({ where: { deletedAt: null } });
  const codes = new Set(all.map((c) => c.code));
  const seen = new Map<string, string>(), seenCode = new Set<string>();
  return read(t, m).map(({ rowNo, rec }) => {
    const { data, warn, error } = cleanClient(rec);
    const label = [data.code, data.name].filter(Boolean).join(" ") || `${rowNo}행`;
    const out = (kind: Kind, message?: string, x: More = {}): Detail => ({
      rowNo, kind, label, data: JSON.stringify(data), diff: JSON.stringify(x.diff ?? []), targetId: x.targetId,
      message: [message, ...warn].filter(Boolean).join(" · ") || undefined,
    });
    if (error) return out("ERROR", error);
    const hits = data.bizNo ? all.filter((c) => c.bizNo === data.bizNo) : [];
    const exact = hits.find((c) => data.code && c.code === data.code);
    const target = exact ?? (hits.length === 1 && (!data.code || !hits[0].code) ? hits[0] : undefined);
    if (target) {
      if (seen.has("id" + target.id)) return out("ERROR", "파일 안에서 같은 거래처가 두 번 나옵니다");
      seen.set("id" + target.id, label);
      const cur = target as unknown as Record<string, string | null>;
      const diff = Object.entries(data).filter(([k, v]) => (cur[k] ?? "") !== v).map(([field, to]) => ({ field, from: cur[field] ?? null, to }));
      return out(diff.length ? "UPDATE" : "SAME", undefined, { diff, targetId: target.id });
    }
    if (!data.name) return out("ERROR", "상호명이 없습니다");
    if (data.code && (codes.has(data.code) || seenCode.has(data.code)))
      return out("ERROR", `거래처 코드 ${data.code}는 이미 사용 중입니다 (사업자등록번호가 없거나 달라 자동 연결하지 않음)`);
    if (data.code) seenCode.add(data.code);
    if (!data.bizNo) return out("REVIEW", "사업자등록번호가 없어 자동 연결하지 않음. 선택하면 새 거래처로 등록");
    const other = hits[0] ? `${hits[0].code ?? ""} ${hits[0].name}`.trim() : seen.get(data.bizNo);
    if (other) return out("DUPLICATE", `사업자등록번호가 '${other}'와 같음. 선택하면 별도 거래처로 등록`);
    seen.set(data.bizNo, label);
    return out("NEW");
  });
}

function toPeriod(type: TaxType, v: string): string | null {
  const s = v.replace(/\s/g, "");
  if (!s) return type === "INCOME" || type === "CORP" ? "연간" : null;
  const same = PERIODS[type].find((p) => p.replace(/\s/g, "") === s);
  if (same) return same;
  if (type === "VAT") {
    if (/간이/.test(s)) return "간이(연간)";
    const g = /([12])기/.exec(s)?.[1];
    const k = /예정/.test(s) ? "예정" : /확정/.test(s) ? "확정" : null;
    return g && k ? `${g}기 ${k}` : null;
  }
  const mon = /^(?:\d{4}[-./년]?)?(\d{1,2})월?$/.exec(s)?.[1];
  if (mon && !/^\d{4}$/.test(s) && PERIODS[type].includes(`${Number(mon)}월`)) return `${Number(mon)}월`;
  if (/^\d{4}년?$/.test(s) && PERIODS[type].includes("연간")) return "연간";
  return null;
}

function toType(raw: string, fallback?: string): TaxType | undefined {
  if (!raw) return isTaxType(fallback) ? fallback : undefined;
  if (raw.includes("부가가치세")) return "VAT";
  if (raw.includes("종소세")) return "INCOME";
  if (raw.includes("명세서")) return "STATEMENT";
  return TAX_TYPES.find((k) => k === raw || raw.includes(TAX[k]));
}

export async function previewFilings(t: Table, m: Mapping, fallback?: string): Promise<Detail[]> {
  const clients = await prisma.client.findMany({ where: { deletedAt: null }, select: { id: true, name: true, bizNo: true } });
  const filings = await prisma.taxFiling.findMany();
  const users = await prisma.user.findMany({ where: { active: true }, select: { id: true, name: true } });
  const seen = new Set<string>();
  return read(t, m).map(({ rowNo, rec }) => {
    const b = digits(rec.bizNo);
    let label = rec.name || rec.bizNo || `${rowNo}행`;
    let d: Rec = rec;
    const out = (kind: Kind, message?: string, x: More = {}): Detail =>
      ({ rowNo, kind, label, message, data: JSON.stringify(d), diff: JSON.stringify(x.diff ?? []), targetId: x.targetId });
    if (!b) return out("ERROR", "사업자등록번호가 없어 거래처에 연결할 수 없습니다");
    const hits = clients.filter((c) => c.bizNo === b);
    if (!hits.length) return out("ERROR", "등록되지 않은 사업자등록번호입니다");
    if (hits.length > 1) return out("DUPLICATE", "같은 사업자등록번호의 거래처가 여러 곳이라 자동 연결하지 않음");
    const clientId = hits[0].id;
    label = hits[0].name;
    const type = toType((rec.taxType ?? "").replace(/\s/g, ""), fallback);
    if (!type) return out("ERROR", "신고종류를 알 수 없습니다");
    const year = Number(/\d{4}/.exec(rec.year ?? rec.period ?? "")?.[0]);
    if (!(year >= 2000 && year <= 2100)) return out("ERROR", "귀속연도를 알 수 없습니다");
    const period = toPeriod(type, rec.period ?? "");
    if (!period) return out("ERROR", `과세기간 '${rec.period ?? ""}'을(를) 해석할 수 없습니다`);
    const kr = (rec.kind ?? "").replace(/\s/g, "");
    const kind = kr ? KINDS[type].find((k) => k === kr) ?? KINDS[type].find((k) => k.startsWith(kr) || kr.startsWith(k)) : type === "STATEMENT" ? undefined : "정기신고";
    if (!kind) return out("ERROR", "신고구분/지급명세서 종류를 알 수 없습니다");
    const dueDate = normDate(rec.dueDate ?? ""), filedDate = normDate(rec.filedDate ?? "");
    if (dueDate === null || filedDate === null) return out("ERROR", "날짜 형식을 알 수 없습니다");
    const st = (rec.status ?? "").replace(/\s/g, "");
    const status = st ? STATUSES.find((s) => s === st) : filedDate ? (type === "STATEMENT" ? "제출완료" : "신고완료") : "";
    if (status === undefined) return out("ERROR", `상태 '${rec.status}'을(를) 해석할 수 없습니다`);
    d = { clientId: String(clientId), taxType: type, year: String(year), period, kind };
    for (const [k, v] of Object.entries({ dueDate, filedDate, status, note: rec.note })) if (v) d[k] = v;
    label += ` · ${TAX[type]} ${year} ${period}`;
    const warn: string[] = [];
    if (rec.assignee) {
      const u = users.filter((x) => x.name === rec.assignee);
      if (u.length === 1) d.assigneeId = String(u[0].id);
      else warn.push(`담당자 '${rec.assignee}' ${u.length ? "동명이인이 있어" : "사용자가 없어"} 거래처 담당자로 지정`);
    }
    const key = [clientId, type, year, period, kind].join("|");
    if (seen.has(key)) return out("ERROR", "파일 안에서 같은 신고가 두 번 나옵니다");
    seen.add(key);
    const old = filings.find((f) => [f.clientId, f.taxType, f.year, f.period, f.kind].join("|") === key);
    if (!old) return out("NEW", [d.dueDate ? "" : "신고예정일은 제안값으로 채움", ...warn].filter(Boolean).join(" · ") || undefined);
    const cur = old as unknown as Record<string, string | null>;
    // 직접 적어 둔 비고는 지우지 않고 엑셀 비고를 아래에 덧붙입니다.
    if (d.note && cur.note) d.note = cur.note.includes(d.note) ? cur.note : `${cur.note}\n${d.note}`;
    const diff = ["dueDate", "filedDate", "status", "note"].filter((k) => d[k] && d[k] !== cur[k]).map((field) => ({ field, from: cur[field] ?? null, to: d[field] }));
    return out(diff.length ? "UPDATE" : "SAME", warn.join(" · ") || undefined, { diff, targetId: old.id });
  });
}

export async function savePreview(logId: number, target: Target, config: unknown, details: Detail[]) {
  await prisma.$transaction([
    prisma.excelImportDetail.deleteMany({ where: { logId } }),
    prisma.excelImportDetail.createMany({ data: details.map((d) => ({ ...d, logId })) }),
    prisma.excelImportLog.update({ where: { id: logId }, data: { target, status: "PREVIEW", config: JSON.stringify(config) } }),
  ]);
}

const TX = { timeout: 120_000, maxWait: 20_000 };
type Tx = Prisma.TransactionClient;

export async function applyImport(logId: number, ids: number[], userName: string) {
  return prisma.$transaction(async (tx) => {
    const claim = await tx.excelImportLog.updateMany({ where: { id: logId, status: "PREVIEW" }, data: { status: "APPLIED", appliedAt: new Date() } });
    if (!claim.count) throw new Error("이미 반영되었거나 미리보기 상태가 아닙니다.");
    const log = await tx.excelImportLog.findUniqueOrThrow({ where: { id: logId }, include: { details: { orderBy: { rowNo: "asc" } } } });
    const chosen = new Set(ids);
    let created = 0, updated = 0;
    for (const d of log.details) {
      if (!chosen.has(d.id)) continue;
      const data = JSON.parse(d.data) as Rec;
      let targetId = d.targetId;
      if (d.kind === "UPDATE" && targetId) {
        await applyUpdate(tx, log.target, targetId, JSON.parse(d.diff) as Diff[], userName);
        updated++;
      } else if (d.kind === "NEW" || (log.target === "CLIENT" && (d.kind === "DUPLICATE" || d.kind === "REVIEW"))) {
        targetId = log.target === "CLIENT" ? await createClient(tx, data) : await createFiling(tx, data, userName);
        created++;
      } else continue;
      await tx.excelImportDetail.update({ where: { id: d.id }, data: { applied: true, targetId } });
    }
    const message = `신규 ${created}건 · 수정 ${updated}건`;
    await tx.excelImportLog.update({ where: { id: logId }, data: { message } });
    await audit(userName, "엑셀 반영", "excel", `${log.fileName}: ${message}`, { entityId: logId, tx });
    return message;
  }, TX);
}

async function createClient(tx: Tx, data: Rec) {
  const taken = data.bizNo && (await tx.client.findUnique({ where: { bizNoKey: data.bizNo } }));
  const c = await tx.client.create({ data: { ...data, name: data.name, bizNoKey: data.bizNo && !taken ? data.bizNo : null } });
  return c.id;
}
async function createFiling(tx: Tx, d: Rec, userName: string) {
  const year = Number(d.year), type = d.taxType as TaxType, clientId = Number(d.clientId);
  const a = await tx.clientAssignment.findUnique({ where: { clientId } });
  const f = await tx.taxFiling.create({
    data: {
      clientId, taxType: type, year, period: d.period, kind: d.kind, filedDate: d.filedDate, note: d.note, assigneeId: d.assigneeId ? Number(d.assigneeId) : a?.userId,
      status: d.status || "예정", dueDate: d.dueDate || suggestDue(type, year, d.period, d.kind) || null,
    },
  });
  await tx.filingTask.create({ data: { filingId: f.id, toStatus: f.status, userName } });
  return f.id;
}
async function applyUpdate(tx: Tx, target: string, id: number, diff: { field: string; to: string | null }[], userName: string) {
  const data = Object.fromEntries(diff.map((x) => [x.field, x.to]));
  if (target === "CLIENT") {
    const c = await tx.client.update({ where: { id }, data });
    await audit(userName, "엑셀로 변경", "client", c.name, { entityId: id, clientId: id, detail: diff, tx });
    return;
  }
  const old = await tx.taxFiling.findUniqueOrThrow({ where: { id } });
  await tx.taxFiling.update({ where: { id }, data });
  await audit(userName, "엑셀로 변경", "filing", `${TAX[old.taxType as TaxType]} ${old.year} ${old.period}`, { entityId: id, clientId: old.clientId, detail: diff, tx });
  if (data.status && data.status !== old.status)
    await tx.filingTask.create({ data: { filingId: id, fromStatus: old.status, toStatus: data.status, userName } });
}

/** 업로드 되돌리기: 이후 사람이 고친 값이나 기록이 달린 거래처는 건드리지 않습니다. */
export async function rollbackImport(logId: number, userName: string) {
  return prisma.$transaction(async (tx) => {
    const claim = await tx.excelImportLog.updateMany({ where: { id: logId, status: "APPLIED" }, data: { status: "ROLLED_BACK" } });
    if (!claim.count) throw new Error("되돌릴 수 있는 상태가 아닙니다.");
    const log = await tx.excelImportLog.findUniqueOrThrow({ where: { id: logId }, include: { details: { where: { applied: true } } } });
    let done = 0, kept = 0;
    for (const d of log.details) {
      const id = d.targetId!;
      const cur = (log.target === "CLIENT" ? await tx.client.findUnique({ where: { id } }) : await tx.taxFiling.findUnique({ where: { id } })) as Record<string, unknown> | null;
      if (!cur) { kept++; continue; }
      if (d.kind === "UPDATE") {
        const diff = JSON.parse(d.diff) as Diff[];
        const back = diff.filter((x) => cur[x.field] === x.to);
        if (back.length) await applyUpdate(tx, log.target, id, back.map((x) => ({ field: x.field, to: x.from })), userName);
        if (back.length === diff.length) done++; else kept++;
        continue;
      }
      const touched = Object.entries(JSON.parse(d.data) as Rec).some(([k, v]) => String(cur[k] ?? "") !== v);
      const linked = log.target === "CLIENT" && (await tx.client.count({
        where: { id, OR: [{ filings: { some: {} } }, { consultations: { some: {} } }, { memos: { some: {} } }, { notes: { some: {} } }, { contacts: { some: {} } }, { files: { some: {} } }, { journals: { some: {} } }, { statements: { some: {} } }, { assignment: { isNot: null } }] },
      }));
      if (touched || linked) { kept++; continue; }
      if (log.target === "CLIENT") await tx.client.delete({ where: { id } });
      else await tx.taxFiling.delete({ where: { id } });
      done++;
    }
    const message = `복구 ${done}건` + (kept ? ` · 이후 사용 중이라 유지 ${kept}건` : "");
    await tx.excelImportLog.update({ where: { id: logId }, data: { message } });
    await audit(userName, "엑셀 복구", "excel", `${log.fileName}: ${message}`, { entityId: logId, tx });
    return message;
  }, TX);
}

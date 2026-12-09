// 서버와 화면에서 함께 쓰는 상수와 순수 함수
export const TAX = { VAT: "부가세", INCOME: "종합소득세", CORP: "법인세", WITHHOLD: "원천세", STATEMENT: "지급명세서" } as const;
export type TaxType = keyof typeof TAX;
export const TAX_TYPES = Object.keys(TAX) as TaxType[];
export const isTaxType = (v: unknown): v is TaxType => typeof v === "string" && Object.hasOwn(TAX, v);

const MONTHS = Array.from({ length: 12 }, (_, i) => `${i + 1}월`);
export const PERIODS: Record<TaxType, string[]> = {
  VAT: ["1기 예정", "1기 확정", "2기 예정", "2기 확정", "간이(연간)"],
  INCOME: ["연간"],
  CORP: ["연간", "중간예납"],
  WITHHOLD: [...MONTHS, "상반기", "하반기"],
  STATEMENT: ["연간", "상반기", "하반기", ...MONTHS],
};
const TAX_KINDS = ["정기신고", "수정신고", "기한후신고", "경정청구"];
export const KINDS: Record<TaxType, string[]> = {
  VAT: TAX_KINDS, INCOME: TAX_KINDS, CORP: TAX_KINDS, WITHHOLD: TAX_KINDS,
  STATEMENT: ["근로소득", "사업소득", "기타소득", "퇴직소득", "이자·배당소득", "일용근로소득", "간이지급명세서(근로)", "간이지급명세서(사업·기타)"],
};

export const STATUSES = ["예정", "자료수집중", "작업중", "검토중", "신고완료", "제출완료", "보완요청", "지연", "해당없음"] as const;
export const DONE: string[] = ["신고완료", "제출완료"];
export const CLOSED: string[] = [...DONE, "해당없음"];
export const CLIENT_STATUSES = ["거래중", "사용중지", "폐업", "해지"];
export const TAX_KIND_OPTIONS = ["일반과세", "간이과세", "면세"];
export const METHODS = ["전화", "방문", "문자", "카카오톡", "이메일", "기타"];
export const CONSULT_STATUSES = ["미처리", "처리중", "처리완료"];
export const LEVELS = ["긴급", "중요", "일반"];

export const ROLES = { ADMIN: "관리자", TAX: "세무사", STAFF: "직원", VIEWER: "조회 전용" } as const;
export type Role = keyof typeof ROLES;
export type Perm =
  | "client.create" | "client.edit" | "client.delete" | "consult.edit" | "filing.edit"
  | "schedule.edit" | "books.edit" | "excel.import" | "excel.export" | "user.manage" | "system.manage";
const STAFF: Perm[] = ["client.create", "client.edit", "consult.edit", "filing.edit", "schedule.edit", "books.edit", "excel.export"];
const TAXP: Perm[] = [...STAFF, "client.delete", "excel.import"];
const PERMS: Record<Role, Perm[]> = {
  ADMIN: [...TAXP, "user.manage", "system.manage"], TAX: TAXP, STAFF, VIEWER: [],
};
export const can = (role: string, p: Perm) => PERMS[role as Role]?.includes(p) ?? false;

export const digits = (s?: string | null) => (s ?? "").replace(/\D/g, "");
export function fmtBiz(b?: string | null) {
  return b && b.length === 10 ? `${b.slice(0, 3)}-${b.slice(3, 5)}-${b.slice(5)}` : (b ?? "");
}
/** 사업자등록번호 검증번호 확인 */
export function validBiz(b: string) {
  if (!/^\d{10}$/.test(b)) return false;
  const n = [...b].map(Number);
  let t = [1, 3, 7, 1, 3, 7, 1, 3, 5].reduce((s, w, i) => s + w * n[i], 0);
  t += Math.floor((n[8] * 5) / 10);
  return (10 - (t % 10)) % 10 === n[9];
}

const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
export const chosung = (s: string) =>
  [...s].map((c) => {
    const k = c.charCodeAt(0) - 0xac00;
    return k >= 0 && k < 11172 ? CHO[Math.floor(k / 588)] : c;
  }).join("");
export const squash = (s?: string | null) => (s ?? "").replace(/\s/g, "").toLowerCase();
/** 공백 무시 부분일치, 초성만 입력하면 초성 검색 */
export function textMatch(value: string | null | undefined, q: string) {
  const v = squash(value), k = squash(q);
  if (!k) return true;
  return v.includes(k) || (/^[ㄱ-ㅎ]+$/.test(k) && chosung(v).includes(k));
}

// ── 날짜 ("YYYY-MM-DD") ──
export const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
const utc = (d: string) => Date.parse(d + "T00:00:00Z");
export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(utc(s)) && new Date(utc(s)).toISOString().startsWith(s);
export const addDays = (d: string, n: number) => new Date(utc(d) + n * 864e5).toISOString().slice(0, 10);
export const dayDiff = (a: string, b: string) => Math.round((utc(a) - utc(b)) / 864e5);
export const weekday = (d: string) => new Date(utc(d)).getUTCDay();
export const dateTime = (d: Date) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" }).format(d);
export function dday(due: string | null | undefined, base = today()) {
  if (!due) return "";
  const n = dayDiff(due, base);
  return n === 0 ? "D-DAY" : n > 0 ? `D-${n}` : `${-n}일 경과`;
}
export const isLate = (f: { status: string; dueDate?: string | null }, base = today()) =>
  f.status === "지연" || (!CLOSED.includes(f.status) && !!f.dueDate && f.dueDate < base);

const ymd = (y: number, m: number, d: number) => {
  // m은 1부터. d=0이면 m월의 말일
  const t = d === 0 ? Date.UTC(y, m, 0) : Date.UTC(y, m - 1, d);
  let s = new Date(t).toISOString().slice(0, 10);
  while (weekday(s) === 0 || weekday(s) === 6) s = addDays(s, 1);
  return s;
};
/** 신고기한 제안값(주말만 반영, 공휴일·연장은 사용자가 수정). 판단할 수 없으면 빈 값 */
export function suggestDue(type: TaxType, year: number, period: string, kind: string): string {
  if (type !== "STATEMENT" && kind !== "정기신고") return "";
  const m = /^(\d+)월$/.exec(period);
  const mon = m ? Number(m[1]) : 0;
  const n = year + 1;
  switch (type) {
    case "VAT":
      return { "1기 예정": ymd(year, 4, 25), "1기 확정": ymd(year, 7, 25), "2기 예정": ymd(year, 10, 25), "2기 확정": ymd(n, 1, 25), "간이(연간)": ymd(n, 1, 25) }[period] ?? "";
    case "INCOME": return ymd(n, 5, 31);
    case "CORP": return period === "중간예납" ? ymd(year, 8, 31) : ymd(n, 3, 31);
    case "WITHHOLD":
      return mon ? ymd(year, mon + 1, 10) : period === "상반기" ? ymd(year, 7, 10) : ymd(n, 1, 10);
    case "STATEMENT":
      if (period === "연간") {
        if (["근로소득", "사업소득", "퇴직소득"].includes(kind)) return ymd(n, 3, 10);
        if (["기타소득", "이자·배당소득"].includes(kind)) return ymd(n, 2, 0);
        return "";
      }
      if (kind === "간이지급명세서(근로)" && !mon) return period === "상반기" ? ymd(year, 7, 31) : ymd(n, 1, 31);
      if (mon && ["일용근로소득", "간이지급명세서(사업·기타)", "간이지급명세서(근로)"].includes(kind)) return ymd(year, mon + 1, 0);
      return "";
  }
}

/** 신고 대상으로 자동 체크할지 여부 */
export function eligible(c: { entity: string | null; taxKind: string | null; withholding: boolean | null }, type: TaxType, period: string) {
  if (type === "VAT") {
    if (period === "간이(연간)") return c.taxKind === "간이과세";
    if (period.includes("예정")) return c.taxKind === "일반과세" && c.entity === "법인";
    return c.taxKind === "일반과세";
  }
  if (type === "INCOME") return c.entity === "개인";
  if (type === "CORP") return c.entity === "법인";
  return c.withholding === true;
}

export type Result = { ok: boolean; message?: string; id?: number };

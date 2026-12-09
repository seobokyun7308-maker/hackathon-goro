// 재무제표 엑셀 읽기: 세무사랑Pro 재무제표 엑셀 출력(제 N(당)기 / 제 N(전)기)과 시스템 양식(과목 | 2025년 | 2024년)을 모두 읽습니다.
import ExcelJS from "exceljs";
import { computeFs, FS_KEYS, parseAmount, type Fs, type FsData, type FsKey } from "./books";
import { cellText } from "./excel";

export const norm = (s: string) =>
  s.replace(/\s+/g, "").replace(/[<＜>＞]/g, "").replace(/^[(（](.*)[)）]$/, "$1")
    .replace(/^[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩⅪⅫ]+[.．]?/, "").replace(/^\d{1,2}[.．]/, "").replace(/^[①-⑳]/, "");

/** 과목 이름 → 항목 */
const LABELS: Record<string, FsKey> = {
  유동자산: "currentAssets", 현금및현금성자산: "cash", 매출채권: "receivables", 재고자산: "inventory", 비유동자산: "nonCurrentAssets",
  유동부채: "currentLiab", 비유동부채: "nonCurrentLiab", 자본금: "capital",
  매출액: "sales", 매출원가: "cogs", 판매비와관리비: "sga", 판매비및일반관리비: "sga", 판매비와일반관리비: "sga",
  영업외수익: "nonOpIncome", 영업외비용: "nonOpExpense", 이자비용: "interest", 법인세등: "tax", 법인세비용: "tax",
};
/** 합계 항목 → 검산용 */
const TOTALS: Record<string, keyof Fs> = {
  자산총계: "totalAssets", 부채총계: "totalLiab", 자본총계: "equity", 매출총이익: "grossProfit", 영업이익: "opIncome",
  법인세차감전이익: "preTax", 법인세차감전순이익: "preTax", 법인세비용차감전순이익: "preTax", 당기순이익: "netIncome",
};
const PART: Record<string, string[]> = { receivables: ["외상매출금", "받을어음"], inventory: ["상품", "제품", "원재료", "재공품", "저장품", "미착품"] };
const TOTAL_LABEL: Record<string, string> = { totalAssets: "자산총계", totalLiab: "부채총계", equity: "자본총계", grossProfit: "매출총이익", opIncome: "영업이익", preTax: "법인세차감전순이익", netIncome: "당기순이익" };

const INCLUDE = /재무상태표|대차대조표|손익계산서|양식/;
const EXCLUDE = /시산표|처분계산서|결손금처리|현금흐름표|자본변동표|원가명세서/;

export type ParsedYear = { year: number; data: FsData; found: FsKey[]; checks: { label: string; file: number; calc: number }[] };
export type Parsed = { years: ParsedYear[]; warnings: string[] };

type Acc = { data: Partial<Record<FsKey, number>>; parts: Record<string, number>; totals: Partial<Record<keyof Fs, number>> };

export function parseFsGrid(sheets: { name: string; grid: string[][]; nums: (number | null)[][] }[], fallbackYear?: number): Parsed {
  const acc = new Map<number, Acc>();
  const warnings: string[] = [];
  const get = (y: number) => { let a = acc.get(y); if (!a) acc.set(y, (a = { data: {}, parts: {}, totals: {} })); return a; };
  for (const { name, grid, nums } of sheets) {
    let mode: "in" | "out" | null = null, years: number[] = [], groups: { col: number; year: number }[] = [];
    grid.forEach((row, r) => {
      const text = row.join(" ");
      const title = row.map((c) => c.replace(/\s+/g, "")).find((c) => EXCLUDE.test(c) || /^(재무상태표|대차대조표|손익계산서)/.test(c));
      if (title) { mode = EXCLUDE.test(title) ? "out" : "in"; years = []; groups = []; return; }
      if (mode === "out") return;
      for (const m of text.matchAll(/(\d{4})\s*년\s*\d{1,2}\s*월\s*\d{1,2}\s*일\s*(현재|까지)/g)) { const y = Number(m[1]); if (!years.includes(y)) years.push(y); }
      // 머리글 행: 제 N(당)기 / 제 N(전)기 / 당기 / 전기 / 2025년
      const head = row.map((c, col) => ({ c: c.replace(/\s+/g, ""), col }))
        .filter(({ c }) => /\(당\)기|^당기$|\(전\)기|^전기$|^(19|20)\d{2}년?(도)?$/.test(c) && !/현재|까지|부터/.test(c));
      if (head.length) {
        groups = head.map(({ c, col }, i) => {
          const y = /^(19|20)\d{2}/.exec(c)?.[0];
          const isPrev = /전/.test(c);
          const year = y ? Number(y) : years[isPrev ? 1 : 0] ?? (fallbackYear ? fallbackYear - (isPrev ? 1 : 0) : NaN);
          return { col, year: Number.isNaN(year) && fallbackYear ? fallbackYear - i : year };
        });
        if (groups.some((g) => !g.year)) { warnings.push(`'${name}' 시트: 연도를 알 수 없어 건너뜀. 불러오기 창에서 당기 연도를 지정해 주세요.`); groups = []; }
        return;
      }
      if (!groups.length) return;
      const first = groups[0].col;
      const labelCell = row.slice(0, first).find((c) => c && parseAmount(c) === null);
      if (!labelCell) return;
      const label = norm(labelCell);
      const key = LABELS[label], total = TOTALS[label], part = Object.entries(PART).find(([, l]) => l.includes(label))?.[0];
      if (!key && !total && !part) return;
      groups.forEach((g, i) => {
        const end = (groups[i + 1]?.col ?? row.length + 1) - 1;
        let v: number | null = null;
        for (let col = g.col; col <= end && col < row.length; col++) {
          const n = nums[r][col] ?? (row[col] ? parseAmount(row[col]) : null);
          if (n !== null && row[col] !== "") v = n;
        }
        if (v === null) return;
        const a = get(g.year);
        if (key && a.data[key] === undefined) a.data[key] = v;
        if (total && a.totals[total] === undefined) a.totals[total] = v;
        if (part) a.parts[part + ":" + label] ??= v;
      });
    });
    if (mode === null && !sheets.some((s) => s.grid.flat().some((c) => INCLUDE.test(c.replace(/\s/g, "")))))
      warnings.push(`'${name}' 시트에서 '재무상태표·손익계산서' 제목을 찾지 못해 표 전체를 읽었습니다.`);
  }
  const out: ParsedYear[] = [...acc.entries()].sort((a, b) => b[0] - a[0]).map(([year, a]) => {
    const found = FS_KEYS.filter((k) => a.data[k] !== undefined);
    for (const k of Object.keys(PART)) {
      if (a.data[k as FsKey] !== undefined) continue;
      const parts = Object.entries(a.parts).filter(([p]) => p.startsWith(k + ":"));
      if (parts.length) { a.data[k as FsKey] = parts.reduce((s, [, v]) => s + v, 0); found.push(k as FsKey); }
    }
    const data = Object.fromEntries(FS_KEYS.map((k) => [k, a.data[k] ?? 0])) as FsData;
    const f = computeFs(data);
    const checks = Object.entries(a.totals).map(([k, v]) => ({ label: TOTAL_LABEL[k], file: v as number, calc: f[k as keyof Fs] as number }));
    return { year, data, found, checks };
  }).filter((y) => y.found.length);
  if (!out.length) warnings.push("재무제표 항목(유동자산·매출액 등)을 찾지 못했습니다. 세무사랑 재무제표 엑셀 또는 시스템 양식인지 확인해 주세요.");
  return { years: out, warnings };
}

export async function parseFsFile(buf: ArrayBuffer, fallbackYear?: number) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const sheets = wb.worksheets.filter((s) => s.rowCount > 0).map((s) => {
    if (s.rowCount > 5000 || s.columnCount > 100) throw new Error("시트가 너무 큽니다.");
    const grid: string[][] = [], nums: (number | null)[][] = [];
    for (let r = 1; r <= s.rowCount; r++) {
      const row = s.getRow(r), g: string[] = [], n: (number | null)[] = [];
      for (let c = 1; c <= s.columnCount; c++) {
        const cell = row.getCell(c), master = !cell.isMerged || cell.master.address === cell.address;
        const v = master ? cell.value : null;
        const raw = v && typeof v === "object" && "result" in v ? v.result : v;
        g.push(master ? cellText(cell.value) : "");
        n.push(typeof raw === "number" ? Math.round(raw) : null);
      }
      grid.push(g); nums.push(n);
    }
    return { name: s.name, grid, nums };
  });
  return parseFsGrid(sheets, fallbackYear);
}

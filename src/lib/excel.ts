import ExcelJS from "exceljs";
import { isDate } from "./const";
import { FIELDS, CLIENT_FIELDS, FILING_FIELDS, type Mapping, type Target } from "./fields";

export type Table = { sheet: string; layout: string; headerRow: number; headers: string[]; rows: { rowNo: number; cells: string[] }[] };

const norm = (s: string) => s.replace(/[\s·_\-*]/g, "").toLowerCase();

export function cellText(v: ExcelJS.CellValue): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((t) => t.text).join("").trim();
    if ("result" in v) return cellText(v.result as ExcelJS.CellValue);
    if ("text" in v) return cellText(v.text as ExcelJS.CellValue);
    return "";
  }
  return String(v).trim();
}

/** 세무사랑Pro "회사코드 LIST" 인쇄 양식: 거래처 하나가 3행을 차지하고 쪽마다 머리글이 반복됩니다. */
function parseBlocks(name: string, g: string[][]): Table | null {
  const isHead = (r: number) =>
    !!g[r + 2] && g[r].some((c) => norm(c) === "사업자등록번호") && g[r + 1].some((c) => norm(c) === "대표자명") && g[r + 2].some((c) => norm(c) === "업태");
  const head = g.findIndex((_, r) => isHead(r));
  if (head < 0) return null;
  const cols: { off: number; c: number; label: string }[] = [];
  for (let off = 0; off < 3; off++)
    g[head + off].forEach((label, c) => { if (label && norm(label) !== "번호") cols.push({ off, c, label: label.replace(/\s/g, "") }); });
  const numCol = g[head].findIndex((c) => norm(c) === "번호");
  const codeCol = g[head].findIndex((c) => norm(c) === "코드");
  if (numCol < 0 || codeCol < 0) return null;
  const rows: Table["rows"] = [];
  for (let r = head; r < g.length; r++) {
    if (isHead(r)) { r += 2; continue; }
    if (!/^\d+$/.test(g[r][numCol] ?? "") || !g[r][codeCol]) continue;
    rows.push({ rowNo: r + 1, cells: cols.map((x) => g[r + x.off]?.[x.c] ?? "") });
    r += 2;
  }
  return { sheet: name, layout: "세무사랑Pro 회사코드 LIST", headerRow: head + 1, headers: cols.map((x) => x.label), rows };
}

/** 세무사랑Pro "부가가치세 전자신고 회사별 첨부서식명" 출력물: 회사 한 곳 아래로 첨부서식이 여러 행 이어집니다. */
function parseAttachForms(name: string, g: string[][]): Table | null {
  const head = g.findIndex((row) => row.some((c) => norm(c) === "서식명") && row.some((c) => norm(c) === "사업자등록번호"));
  if (head < 0 || !g.slice(0, head).some((row) => row.some((c) => /부가가치세\s*전자신고/.test(c)))) return null;
  const col = (l: string) => g[head].findIndex((c) => norm(c) === l);
  const [codeC, nameC, bizC, formC] = [col("코드"), col("회사명"), col("사업자등록번호"), col("서식명")];
  if (codeC < 0 || bizC < 0 || formC < 0) return null;
  const top = g.slice(0, head).flat();
  const m = top.map((c) => /(\d{4})\.(\d{1,2})\s*~\s*(\d{4})\.(\d{1,2})/.exec(c)).find(Boolean);
  const range = m ? `${m[1]}.${m[2].padStart(2, "0")}~${m[3]}.${m[4].padStart(2, "0")}` : "";
  const mi = top.findIndex((c) => /^담당자\s*:?$/.test(c.trim()));
  const staff = mi >= 0 ? top.slice(mi + 1).find(Boolean) ?? "" : "";
  const list: { rowNo: number; code: string; name: string; biz: string; forms: string[] }[] = [];
  for (let r = head + 1; r < g.length; r++) {
    const row = g[r];
    if (row[codeC] && row[bizC]) list.push({ rowNo: r + 1, code: row[codeC], name: nameC >= 0 ? row[nameC] : "", biz: row[bizC], forms: [] });
    if (row[formC] && list.length) list[list.length - 1].forms.push(row[formC]);
  }
  const SPAN: Record<string, string> = { "1-3": "1기 예정", "4-6": "1기 확정", "1-6": "1기 확정", "7-9": "2기 예정", "10-12": "2기 확정", "7-12": "2기 확정" };
  const period = (forms: string[]) =>
    forms.some((f) => f.includes("간이과세자")) ? "간이(연간)" : m ? SPAN[`${Number(m[2])}-${Number(m[4])}`] ?? range : "";
  return {
    sheet: name, layout: "세무사랑Pro 부가세 전자신고 첨부서식", headerRow: head + 1,
    headers: ["코드", "회사명", "사업자등록번호", "신고종류", "귀속연도", "과세기간", "담당자", "비고"],
    rows: list.map((x) => ({
      rowNo: x.rowNo,
      cells: [x.code, x.name, x.biz, "부가가치세", m?.[1] ?? "", period(x.forms), staff,
        `전자신고 첨부서식${range ? `(${range})` : ""}: ${x.forms.join(", ")}`],
    })),
  };
}

function parseFlat(name: string, g: string[][], headerRow?: number): Table {
  const alias = new Set([...Object.values(CLIENT_FIELDS), ...Object.values(FILING_FIELDS)].flatMap(([, a]) => a.map(norm)));
  let h = (headerRow ?? 0) - 1;
  if (h < 0) {
    let best = 0;
    g.slice(0, 30).forEach((row, i) => {
      const score = row.filter((c) => c && alias.has(norm(c))).length;
      if (score > best) { best = score; h = i; }
    });
    if (h < 0) h = Math.max(0, g.findIndex((row) => row.filter(Boolean).length >= 3));
  }
  const headers = g[h] ?? [];
  const rows = g.map((cells, i) => ({ rowNo: i + 1, cells })).slice(h + 1)
    .filter((r) => r.cells.some(Boolean) && r.cells.join() !== headers.join());
  return { sheet: name, layout: "일반 표", headerRow: h + 1, headers, rows };
}

/** 개인의 주민등록번호는 DB로 넘기지 않습니다. 같은 대표자 묶음만 계산하고 값은 버립니다. */
function stripResidentNo(t: Table): Table {
  const H = t.headers.map(norm);
  const col = H.findIndex((h) => h.includes("주민") || h.includes("법인등록번호"));
  const ent = H.findIndex((h) => CLIENT_FIELDS.entity[1].some((a) => norm(a) === h));
  const code = H.findIndex((h) => CLIENT_FIELDS.code[1].some((a) => norm(a) === h));
  const isCorp = (r: string[]) => ent >= 0 && /법인/.test(r[ent] ?? "");
  const groups = new Map<string, string[]>();
  if (col >= 0 && code >= 0)
    for (const r of t.rows) {
      const no = (r.cells[col] ?? "").replace(/\D/g, "");
      if (!isCorp(r.cells) && no.length === 13) groups.set(no, [...(groups.get(no) ?? []), r.cells[code]]);
    }
  const RRN = /(?<!\d)\d{6}\s*-\s*[1-8]\d{6}(?!\d)/g;
  const rows = t.rows.map((r) => {
    const g = col >= 0 ? groups.get((r.cells[col] ?? "").replace(/\D/g, "")) : undefined;
    const corp = isCorp(r.cells) || (ent < 0 && H[col] === "법인등록번호");
    const cells = t.headers.map((_, i) => {
      const v = r.cells[i] ?? "";
      if (i === col) return corp ? v : "";
      return H[i].includes("주민") ? "" : v.replace(RRN, "(주민번호 제외)");
    });
    return { rowNo: r.rowNo, cells: [...cells, g && g.length > 1 ? g[0] : ""] };
  });
  return { ...t, headers: [...t.headers, "동일대표자묶음"], rows };
}

/** file: 파일 경로(초기 구축 스크립트) 또는 파일 내용(업로드·DB 보관 원본) */
export async function parseExcel(file: string | Uint8Array, headerRow?: number): Promise<Table[]> {
  const wb = new ExcelJS.Workbook();
  if (typeof file === "string") await wb.xlsx.readFile(file);
  else await wb.xlsx.load(Buffer.from(file) as unknown as ArrayBuffer);
  return wb.worksheets.filter((s) => s.rowCount > 0).map((s) => {
    if (s.rowCount > 20000 || s.columnCount > 200) throw new Error("시트가 너무 큽니다 (최대 20,000행·200열).");
    const g = Array.from({ length: s.rowCount }, (_, r) =>
      Array.from({ length: s.columnCount }, (_, c) => {
        const cell = s.getRow(r + 1).getCell(c + 1);
        return cell.isMerged && cell.master.address !== cell.address ? "" : cellText(cell.value);
      }));
    return stripResidentNo((headerRow ? null : parseAttachForms(s.name, g) ?? parseBlocks(s.name, g)) ?? parseFlat(s.name, g, headerRow));
  });
}

export function autoMap(headers: string[], target: Target): Mapping {
  const H = headers.map(norm), m: Mapping = {}, used = new Set<number>();
  const take = (f: string, i: number) => { if (i >= 0) { m[f] = i; used.add(i); } };
  const entries = Object.entries(FIELDS[target]);
  for (const [f, [, al]] of entries)
    for (const a of al) if (!(f in m)) take(f, H.findIndex((h, i) => !used.has(i) && h === norm(a)));
  for (const [f, [, al]] of entries)
    for (const a of al) if (!(f in m) && a.length >= 3) take(f, H.findIndex((h, i) => !used.has(i) && h.includes(norm(a))));
  return m;
}
export function guessTarget(headers: string[]): Target {
  const m = autoMap(headers, "FILING");
  return "bizNo" in m && ("taxType" in m || "filedDate" in m || ("year" in m && "status" in m)) ? "FILING" : "CLIENT";
}

export function normPhone(v: string) {
  const s = v.replace(")", "-").replace(/\s/g, "");
  return s.replace(/\D/g, "").length >= 8 ? s : "";
}
/** 날짜를 YYYY-MM-DD로. 빈 값은 "", 해석할 수 없으면 null */
export function normDate(v: string): string | null {
  if (!v) return "";
  if (/^\d{5}(\.\d+)?$/.test(v)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(v)) * 864e5).toISOString().slice(0, 10);
  const m = /^(\d{4})\D{0,2}(\d{1,2})\D{0,2}(\d{1,2})(?!\d)/.exec(v);
  if (!m) return null;
  const s = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  return isDate(s) ? s : null;
}

// PDF·이미지 문서 읽기: 모두 이 컴퓨터 안에서 처리합니다(외부 AI·OCR 서비스로 보내지 않음).
// - PDF: 글자 정보(텍스트 레이어)를 위치와 함께 꺼냅니다. 스캔본처럼 글자 정보가 없으면 읽지 못합니다.
// - PNG·JPG: tesseract.js 글자 인식(OCR, 한글+영문). 언어 데이터는 처음 한 번 내려받아 캐시 폴더에 보관합니다(Vercel은 /tmp).
// 꺼낸 글자는 위치로 줄·칸을 맞춰 표(grid)로 만들고, 재무제표 읽기(parseFsGrid)와 메모 본문에 함께 씁니다.
import path from "node:path";
import fs from "node:fs";
import { UPLOAD_MAX } from "./blob";
import { CACHE_DIR } from "./paths";
import { parseAmount } from "./books";
import { parseFsGrid, type Parsed } from "./fs-import";
import { maskRrn } from "./privacy";

export const DOC_EXTS = [".pdf", ".png", ".jpg", ".jpeg"];
export const DOC_MAX = Math.min(20 * 1024 * 1024, UPLOAD_MAX);
const MAX_PAGES = 30;

type Tok = { s: string; x: number; y: number; w: number; h: number };
type Sheet = { name: string; grid: string[][]; nums: (number | null)[][] };
export type DocResult = { kind: "pdf" | "image"; pages: number; text: string; fs: Parsed; bizNos: string[]; masked: number };

const isNum = (s: string) => /^[-(]?[\d,]+\)?$/.test(s.replace(/\s/g, "")) && /\d/.test(s);

/** 위치가 있는 글자 조각들 → 줄 단위 칸 목록. 숫자는 오른쪽 끝, 글자는 왼쪽 끝 기준으로 칸 번호를 매깁니다. */
function layout(toks: Tok[], name: string, unit: number): { sheet: Sheet; lines: string[] } {
  const rows: Tok[][] = [];
  for (const t of [...toks].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const r = rows.find((row) => Math.abs(row[0].y - t.y) <= Math.max(2, Math.min(row[0].h, t.h) * 0.45));
    if (r) r.push(t); else rows.push([t]);
  }
  const grid: string[][] = [], nums: (number | null)[][] = [], lines: string[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    // 붙어 있는 조각(간격이 글자 높이의 0.35배 미만)은 한 덩어리로 합칩니다.
    const merged: Tok[] = [];
    for (const t of row) {
      const p = merged.at(-1);
      if (p && t.x - (p.x + p.w) < Math.max(1.5, Math.min(p.h, t.h) * 0.35)) { p.s += t.s; p.w = t.x + t.w - p.x; }
      else merged.push({ ...t });
    }
    lines.push(merged.map((m) => m.s.trim()).filter(Boolean).join(" "));
    // 첫 숫자 앞의 글자들은 과목 이름 한 칸으로 합칩니다(세무사랑 출력은 '매   출   채   권'처럼 글자 사이를 띄움).
    const firstNum = merged.findIndex((m) => isNum(m.s));
    const cells: { col: number; s: string; n: number | null }[] = [];
    const labelEnd = firstNum < 0 ? merged.length : firstNum;
    let i = 0;
    if (labelEnd > 0 && merged.slice(0, labelEnd).every((m, k, a) => k === 0 || m.x - (a[k - 1].x + a[k - 1].w) < unit * 6)) {
      cells.push({ col: Math.floor(merged[0].x / unit), s: merged.slice(0, labelEnd).map((m) => m.s).join(" "), n: null });
      i = labelEnd;
    }
    for (; i < merged.length; i++) {
      const m = merged[i], num = isNum(m.s);
      cells.push({ col: Math.floor((num ? m.x + m.w : m.x) / unit), s: m.s.trim(), n: num ? parseAmount(m.s) : null });
    }
    const width = Math.max(0, ...cells.map((c) => c.col)) + 1;
    const g = Array<string>(width).fill(""), n = Array<number | null>(width).fill(null);
    for (const c of cells) {
      let col = c.col;
      while (g[col]) col++; // 같은 칸에 두 조각이 떨어지면 오른쪽으로 밀기
      g[col] = c.s; n[col] = c.n;
    }
    grid.push(g); nums.push(n);
  }
  return { sheet: { name, grid, nums }, lines };
}

async function readPdf(buf: Uint8Array) {
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(buf);
  const pages = pdf.numPages;
  if (pages > MAX_PAGES) throw new DocError(`${MAX_PAGES}쪽 이하 PDF만 읽을 수 있습니다. (이 파일: ${pages}쪽)`);
  const sheets: Sheet[] = [], text: string[] = [];
  for (let p = 1; p <= pages; p++) {
    const page = await pdf.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const toks: Tok[] = [];
    for (const it of tc.items) {
      if (!("str" in it) || !it.str.trim()) continue;
      const h = Math.abs(it.transform[3]) || it.height || 10;
      toks.push({ s: it.str, x: it.transform[4], y: vp.height - it.transform[5], w: it.width, h });
    }
    const { sheet, lines } = layout(toks, `${p}쪽`, 10);
    sheets.push(sheet); text.push(lines.join("\n"));
  }
  if (!text.join("").replace(/\s/g, "")) throw new DocError("글자 정보가 없는 PDF(스캔본)입니다. 페이지를 PNG·JPG 이미지로 저장해 올리면 글자 인식으로 읽을 수 있습니다.");
  return { pages, sheets, text: text.join("\n\n") };
}

async function readImage(buf: Buffer) {
  const { createWorker, PSM } = await import("tesseract.js");
  const cachePath = path.join(CACHE_DIR, "ocr");
  fs.mkdirSync(cachePath, { recursive: true });
  const worker = await createWorker(["kor", "eng"], 1, { cachePath });
  try {
    // 작은 캡처·표 이미지는 인식률이 낮아 회색조로 바꾸고 가로 2,000px 정도까지(최대 2배) 키워 읽습니다.
    // 표 이미지는 '여러 크기의 글자가 한 단으로 이어지는 문서(PSM 4)'로 읽을 때 칸 사이 숫자를 가장 잘 읽었습니다.
    const sharp = (await import("sharp")).default;
    const img = sharp(buf, { limitInputPixels: 60_000_000 }).rotate();
    const meta = await img.metadata();
    const scale = meta.width ? Math.min(2, Math.max(1, 2000 / meta.width)) : 1;
    const pre = await img.grayscale().resize(meta.width ? Math.round(meta.width * scale) : undefined, null, { kernel: "lanczos3" }).png().toBuffer();
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_COLUMN, preserve_interword_spaces: "1" });
    const { data } = await worker.recognize(pre, {}, { blocks: true, text: true });
    const toks: Tok[] = [];
    for (const b of data.blocks ?? []) for (const para of b.paragraphs) for (const line of para.lines) for (const w of line.words) {
      if (!w.text.trim() || w.confidence < 20) continue;
      toks.push({ s: w.text, x: w.bbox.x0, y: (w.bbox.y0 + w.bbox.y1) / 2, w: w.bbox.x1 - w.bbox.x0, h: w.bbox.y1 - w.bbox.y0 });
    }
    const unit = Math.max(8, median(toks.map((t) => t.h)) * 0.8);
    const { sheet } = layout(toks, "이미지", unit);
    // 본문은 OCR이 낸 줄 글을 그대로 씁니다(띄어쓰기 보존). 칸 사이 넓은 공백만 3칸으로 줄입니다.
    const text = data.text.split("\n").map((l) => l.replace(/ {4,}/g, "   ").trimEnd()).filter((l) => l.trim()).join("\n");
    if (!text.replace(/\s/g, "")) throw new DocError("이미지에서 글자를 찾지 못했습니다. 더 선명한 이미지로 올려 주세요.");
    return { pages: 1, sheets: [sheet], text };
  } finally { await worker.terminate(); }
}

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };

export class DocError extends Error {}


export async function readDoc(name: string, data: ArrayBuffer, fallbackYear?: number): Promise<DocResult> {
  const ext = path.extname(name).toLowerCase();
  const isPdf = ext === ".pdf";
  if (!DOC_EXTS.includes(ext)) throw new DocError("PDF·PNG·JPG 파일만 읽을 수 있습니다.");
  const head = new Uint8Array(data.slice(0, 8));
  const sig = isPdf ? head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46
    : ext === ".png" ? head[0] === 0x89 && head[1] === 0x50 : head[0] === 0xff && head[1] === 0xd8;
  if (!sig) throw new DocError("파일 내용이 확장자와 맞지 않습니다. 손상되었거나 다른 형식의 파일입니다.");
  const r = isPdf ? await readPdf(new Uint8Array(data)) : await readImage(Buffer.from(data));
  // 재무제표 숫자 칸에 주민등록번호가 섞일 일은 없지만, 표에서도 같은 규칙으로 가립니다.
  const sheets = r.sheets.map((s) => ({ ...s, grid: s.grid.map((row) => row.map((c) => maskRrn(c).text)) }));
  const fsParsed = parseFsGrid(sheets, fallbackYear);
  const m = maskRrn(r.text);
  const bizNos = [...new Set([...m.text.matchAll(/(?<!\d)(\d{3})\s*-\s*(\d{2})\s*-\s*(\d{5})(?!\d)/g)].map((x) => `${x[1]}-${x[2]}-${x[3]}`))];
  return { kind: isPdf ? "pdf" : "image", pages: r.pages, text: m.text.slice(0, 20000), fs: fsParsed, bizNos, masked: m.count };
}


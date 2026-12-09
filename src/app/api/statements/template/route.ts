import ExcelJS from "exceljs";
import { getUser } from "@/lib/auth";
import { today } from "@/lib/const";

const ROWS: [string, boolean?][] = [
  ["유동자산"], ["현금및현금성자산"], ["매출채권"], ["재고자산"], ["비유동자산"], ["자산총계", true],
  ["유동부채"], ["비유동부채"], ["부채총계", true], ["자본금"], ["자본총계", true],
  ["매출액"], ["매출원가"], ["매출총이익", true], ["판매비와관리비"], ["영업이익", true], ["영업외수익"], ["영업외비용"], ["이자비용"],
  ["법인세차감전순이익", true], ["법인세비용"], ["당기순이익", true],
];

/** 세무사랑 엑셀이 없을 때 직접 채워 올리는 양식 */
export async function GET(req: Request) {
  if (!(await getUser())) return new Response("로그인이 필요합니다.", { status: 401 });
  const y = Number(new URL(req.url).searchParams.get("year")) || Number(today().slice(0, 4)) - 1;
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("재무제표 양식");
  const F = { name: "맑은 고딕", size: 10 };
  ws.addRow(["재무제표 불러오기 양식 (단위: 원)"]).font = { ...F, size: 13, bold: true };
  ws.addRow(["흰 칸에 금액을 적고 저장한 뒤 [엑셀 불러오기]로 올리세요. 회색 합계 칸은 검산용이라 비워도 됩니다. 손실·음수는 -1,000 으로 적습니다."]).font = { ...F, color: { argb: "FF595959" } };
  ws.addRow([]);
  const h = ws.addRow(["과목", `${y}년`, `${y - 1}년`, `${y - 2}년`]);
  h.font = { ...F, bold: true, color: { argb: "FFFFFFFF" } };
  h.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F3864" } }; c.alignment = { horizontal: "center" }; });
  for (const [label, sum] of ROWS) {
    const r = ws.addRow([label]);
    r.font = { ...F, bold: !!sum };
    for (let c = 2; c <= 4; c++) {
      const cell = r.getCell(c);
      cell.numFmt = "#,##0;-#,##0";
      cell.font = sum ? F : { ...F, color: { argb: "FF0000FF" } };
      if (sum) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
      cell.border = { bottom: { style: "hair", color: { argb: "FFBFBFBF" } } };
    }
  }
  ws.getColumn(1).width = 22; [2, 3, 4].forEach((c) => (ws.getColumn(c).width = 20));
  ws.views = [{ state: "frozen", ySplit: 4 }];
  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`재무제표_불러오기_양식.xlsx`)}`,
    },
  });
}

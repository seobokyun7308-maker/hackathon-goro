import ExcelJS from "exceljs";
import { today } from "./const";

export async function sheetResponse(name: string, headers: string[], rows: (string | number | null)[][]) {
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.addRow(headers).font = { bold: true };
  for (const r of rows) ws.addRow(r);
  ws.columns.forEach((c, i) => { c.width = Math.min(40, Math.max(10, ...[headers[i], ...rows.slice(0, 200).map((r) => r[i])].map((v) => String(v ?? "").length * 1.6))); });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${name}_${today()}.xlsx`)}`,
    },
  });
}

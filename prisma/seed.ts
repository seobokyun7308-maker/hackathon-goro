// date 폴더의 회사등록 엑셀로 거래처를 구축합니다. 이미 거래처가 있으면 아무것도 하지 않습니다.
import { readdirSync, readFileSync } from "node:fs";
import { putBlob } from "../src/lib/blob";
import path from "node:path";
import { autoMap, parseExcel } from "../src/lib/excel";
import { applyImport, previewClients, savePreview } from "../src/lib/importer";
import { prisma } from "../src/lib/prisma";

async function main() {
  if (await prisma.client.count()) return console.log("거래처가 이미 있어 건너뜁니다. 추가 자료는 화면의 '엑셀 연동'을 이용하세요.");
  for (const f of readdirSync("date").filter((f) => f.endsWith(".xlsx") && !f.startsWith("~$"))) {
    const full = path.resolve("date", f);
    for (const t of await parseExcel(full)) {
      const mapping = autoMap(t.headers, "CLIENT");
      if (!("name" in mapping)) { console.log(`${f}/${t.sheet}: 상호명 열이 없어 건너뜀`); continue; }
      const log = await prisma.excelImportLog.create({ data: { fileName: f, storedAs: await putBlob(readFileSync(full), ".xlsx") } });
      const details = await previewClients(t, mapping);
      await savePreview(log.id, "CLIENT", { sheet: t.sheet, mapping }, details);
      // 최초 구축은 중복·번호 없음도 모두 등록하고 화면에서 '확인 필요'로 표시합니다.
      const rows = await prisma.excelImportDetail.findMany({ where: { logId: log.id, kind: { in: ["NEW", "DUPLICATE", "REVIEW"] } } });
      console.log(f, t.layout, `${t.rows.length}건 →`, await applyImport(log.id, rows.map((r) => r.id), "초기 구축"));
      const n: Record<string, number> = {};
      for (const d of details) n[d.kind] = (n[d.kind] ?? 0) + 1;
      console.log(n, Object.entries(mapping).map(([k, i]) => `${t.headers[i]}→${k}`).join(", "));
    }
  }
}
main().finally(() => prisma.$disconnect());

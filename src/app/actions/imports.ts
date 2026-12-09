"use server";
import { AppError, run, str } from "@/lib/action";
import { getBlob } from "@/lib/blob";
import { parseExcel } from "@/lib/excel";
import { FIELDS, type Mapping, type Target } from "@/lib/fields";
import { applyImport, previewClients, previewFilings, rollbackImport, savePreview } from "@/lib/importer";
import { prisma } from "@/lib/prisma";

export async function previewImport(id: number, fd: FormData) {
  return run("excel.import", async () => {
    const log = await prisma.excelImportLog.findUniqueOrThrow({ where: { id } });
    if (log.status !== "UPLOADED" && log.status !== "PREVIEW") throw new AppError("이미 반영된 업로드입니다.");
    const target: Target = fd.get("target") === "FILING" ? "FILING" : "CLIENT";
    const headerRow = Number(fd.get("headerRow")) || undefined, sheet = str(fd, "sheet"), fallback = str(fd, "taxType") ?? undefined;
    const file = await getBlob(log.storedAs);
    if (!file) throw new AppError("원본 파일이 없습니다. 다시 업로드해 주세요.");
    const t = (await parseExcel(file, headerRow)).find((x) => x.sheet === sheet);
    if (!t) throw new AppError("시트를 찾을 수 없습니다.");
    const mapping: Mapping = {};
    for (const f of Object.keys(FIELDS[target])) {
      const v = fd.get("map_" + f);
      if (typeof v === "string" && v !== "" && Number(v) < t.headers.length) mapping[f] = Number(v);
    }
    const must = target === "CLIENT" ? ["bizNo", "name"] : ["bizNo"];
    if (must.some((f) => !(f in mapping))) throw new AppError(`${must.map((f) => FIELDS[target][f][0]).join(", ")} 열은 꼭 지정해야 합니다.`);
    const details = target === "CLIENT" ? await previewClients(t, mapping) : await previewFilings(t, mapping, fallback);
    if (!details.length) throw new AppError("읽을 데이터가 없습니다. 머리글 행을 확인해 주세요.");
    await savePreview(id, target, { sheet, headerRow, taxType: fallback, mapping }, details);
  });
}

const msg = (e: unknown) => {
  // importer가 사용자용으로 던진 한국어 메시지만 그대로 보여줍니다.
  if (e instanceof Error && !("code" in e) && /^[가-힣]/.test(e.message)) return new AppError(e.message);
  return e;
};
export async function applyNow(id: number, ids: number[]) {
  return run("excel.import", async (u) => {
    if (!ids.length) throw new AppError("반영할 항목을 선택해 주세요.");
    try { return await applyImport(id, ids, u.name); } catch (e) { throw msg(e); }
  });
}
export async function rollbackNow(id: number) {
  return run("excel.import", async (u) => {
    try { return await rollbackImport(id, u.name); } catch (e) { throw msg(e); }
  });
}
export async function discardImport(id: number) {
  return run("excel.import", async () => {
    await prisma.excelImportLog.delete({ where: { id, status: { in: ["UPLOADED", "PREVIEW"] } } });
  });
}

import { randomUUID } from "node:crypto";
import { unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { audit } from "@/lib/audit";
import { getUser } from "@/lib/auth";
import { can } from "@/lib/const";
import { parseExcel } from "@/lib/excel";
import { UPLOAD_DIR } from "@/lib/paths";
import { prisma } from "@/lib/prisma";

const MAX = 15 * 1024 * 1024;

export async function POST(req: Request) {
  const u = await getUser();
  if (!u || !can(u.role, "excel.import")) return Response.json({ message: "권한이 없습니다." }, { status: 403 });
  if (Number(req.headers.get("content-length")) > MAX * 10) return Response.json({ message: "한 번에 올릴 수 있는 용량을 넘었습니다." }, { status: 413 });
  const files = (await req.formData()).getAll("files").filter((f) => f instanceof File);
  const results: { name: string; id?: number; error?: string }[] = [];
  for (const f of files) {
    if (!/[.]xlsx$/i.test(f.name)) { results.push({ name: f.name, error: "xlsx 파일만 지원합니다. 엑셀에서 '다른 이름으로 저장 → Excel 통합 문서(.xlsx)'로 바꿔 주세요." }); continue; }
    if (f.size > MAX) { results.push({ name: f.name, error: "15MB 이하 파일만 올릴 수 있습니다." }); continue; }
    const storedAs = path.join(UPLOAD_DIR, randomUUID() + ".xlsx");
    await writeFile(storedAs, Buffer.from(await f.arrayBuffer()));
    try {
      if (!(await parseExcel(storedAs)).length) throw new Error("빈 파일");
    } catch {
      await unlink(storedAs).catch(() => {});
      results.push({ name: f.name, error: "파일을 읽을 수 없습니다. 암호가 걸려 있거나 손상된 파일인지 확인해 주세요." });
      continue;
    }
    const log = await prisma.excelImportLog.create({ data: { fileName: f.name.slice(0, 200), storedAs, userId: u.id } });
    await audit(u.name, "엑셀 업로드", "excel", log.fileName, { entityId: log.id });
    results.push({ name: f.name, id: log.id });
  }
  return Response.json({ results });
}

import { getUser } from "@/lib/auth";
import { can } from "@/lib/const";
import { checkFile, FILE_MAX, saveClientFile } from "@/lib/files";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await getUser();
  if (!u || !can(u.role, "consult.edit")) return Response.json({ message: "권한이 없습니다." }, { status: 403 });
  const clientId = Number((await params).id);
  if (!Number.isInteger(clientId) || !(await prisma.client.count({ where: { id: clientId, deletedAt: null } })))
    return Response.json({ message: "거래처를 찾을 수 없습니다." }, { status: 404 });
  if (Number(req.headers.get("content-length")) > FILE_MAX * 5) return Response.json({ message: "한 번에 올릴 수 있는 용량을 넘었습니다." }, { status: 413 });
  const fd = await req.formData();
  const note = typeof fd.get("note") === "string" ? String(fd.get("note")).trim().slice(0, 500) : "";
  const results: { name: string; ok: boolean; error?: string }[] = [];
  for (const f of fd.getAll("files").filter((x) => x instanceof File)) {
    const err = checkFile(f.name, f.size);
    if (err) { results.push({ name: f.name, ok: false, error: err }); continue; }
    try {
      await saveClientFile(clientId, f.name, new Uint8Array(await f.arrayBuffer()), u, note);
      results.push({ name: f.name, ok: true });
    } catch (e) {
      console.error(e);
      results.push({ name: f.name, ok: false, error: "저장하지 못했습니다." });
    }
  }
  if (!results.length) return Response.json({ message: "파일을 선택해 주세요." }, { status: 400 });
  return Response.json({ results });
}

import { readFile } from "node:fs/promises";
import { getUser } from "@/lib/auth";
import { filePath } from "@/lib/files";
import { prisma } from "@/lib/prisma";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await getUser();
  if (!u) return new Response("로그인이 필요합니다.", { status: 401 });
  const id = Number((await params).id);
  const f = Number.isInteger(id) ? await prisma.clientFile.findFirst({ where: { id, client: { deletedAt: null } } }) : null;
  if (!f) return new Response("없는 파일입니다.", { status: 404 });
  let data: Buffer;
  try { data = await readFile(filePath(f.storedAs)); } catch { return new Response("파일 본문이 없습니다. 백업에서 복원되었거나 삭제된 파일일 수 있습니다.", { status: 410 }); }
  const ascii = f.fileName.replace(/[^\x20-\x7e]/g, "_").replace(/[\\"]/g, "_");
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.fileName)}`,
      "Content-Length": String(data.byteLength),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}

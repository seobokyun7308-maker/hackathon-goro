import { audit } from "@/lib/audit";
import { getUser } from "@/lib/auth";
import { backupFile } from "@/lib/backup";
import { can } from "@/lib/const";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await getUser();
  if (!u || !can(u.role, "system.manage")) return new Response("권한이 없습니다.", { status: 403 });
  const id = Number((await params).id);
  const f = Number.isInteger(id) ? await backupFile(id) : null;
  if (!f) return new Response("없는 백업입니다.", { status: 404 });
  await audit(u.name, "백업 다운로드", "system", f.name);
  return new Response(f.data, { headers: { "Content-Type": "application/gzip", "Content-Disposition": `attachment; filename="${f.name}"`, "Content-Length": String(f.data.byteLength), "Cache-Control": "no-store" } });
}

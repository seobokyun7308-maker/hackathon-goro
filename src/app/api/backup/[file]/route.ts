import { readFile } from "node:fs/promises";
import { audit } from "@/lib/audit";
import { getUser } from "@/lib/auth";
import { backupPath } from "@/lib/backup";
import { can } from "@/lib/const";

export async function GET(_: Request, { params }: { params: Promise<{ file: string }> }) {
  const u = await getUser();
  if (!u || !can(u.role, "system.manage")) return new Response("권한이 없습니다.", { status: 403 });
  const { file } = await params;
  let p: string;
  try { p = backupPath(file); } catch { return new Response("없는 파일입니다.", { status: 404 }); }
  await audit(u.name, "백업 다운로드", "system", file);
  return new Response(new Uint8Array(await readFile(p)), { headers: { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${file}"`, "Cache-Control": "no-store" } });
}

import { getUser } from "@/lib/auth";
import { can } from "@/lib/const";
import { parseFsFile } from "@/lib/fs-import";
import { prisma } from "@/lib/prisma";
import { mb, UPLOAD_MAX } from "@/lib/blob";

const MAX = Math.min(10 * 1024 * 1024, UPLOAD_MAX);

/** 재무제표 엑셀을 읽어 미리보기용 값만 돌려줍니다. 저장은 화면에서 확인 후 따로 합니다. 파일은 보관하지 않습니다. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await getUser();
  if (!u || !can(u.role, "books.edit")) return Response.json({ message: "권한이 없습니다." }, { status: 403 });
  const clientId = Number((await params).id);
  if (!Number.isInteger(clientId) || !(await prisma.client.count({ where: { id: clientId, deletedAt: null } })))
    return Response.json({ message: "거래처를 찾을 수 없습니다." }, { status: 404 });
  const fd = await req.formData();
  const f = fd.get("file");
  if (!(f instanceof File) || !f.size) return Response.json({ message: "파일을 선택해 주세요." }, { status: 400 });
  if (!/\.xlsx$/i.test(f.name)) return Response.json({ message: "xlsx 파일만 읽을 수 있습니다. 엑셀에서 'Excel 통합 문서(.xlsx)'로 저장해 주세요." }, { status: 400 });
  if (f.size > MAX) return Response.json({ message: `${mb(MAX)} 이하 파일만 읽을 수 있습니다.` }, { status: 400 });
  const y = Number(fd.get("year"));
  try {
    const r = await parseFsFile(await f.arrayBuffer(), y >= 2000 && y <= 2100 ? y : undefined);
    const existing = (await prisma.financialStatement.findMany({ where: { clientId }, select: { year: true } })).map((s) => s.year);
    return Response.json({ ...r, existing, fileName: f.name });
  } catch (e) {
    console.error(e);
    return Response.json({ message: "파일을 읽을 수 없습니다. 암호가 걸려 있거나 손상된 파일인지 확인해 주세요." }, { status: 400 });
  }
}

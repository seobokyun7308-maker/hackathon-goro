import path from "node:path";
import { getUser } from "@/lib/auth";
import { can, digits } from "@/lib/const";
import { DOC_EXTS, DOC_MAX, DocError, readDoc } from "@/lib/doc-read";
import { prisma } from "@/lib/prisma";

/**
 * PDF·PNG·JPG 문서를 읽어 미리보기용 내용(글자, 재무제표 값)만 돌려줍니다.
 * 파일은 여기서 보관하지 않습니다. 저장은 화면에서 확인한 뒤 재무제표·메모·첨부파일 기능으로 따로 합니다.
 * 읽기는 모두 이 서버 안에서 하며 외부 서비스로 보내지 않습니다.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await getUser();
  if (!u || !(can(u.role, "books.edit") || can(u.role, "consult.edit"))) return Response.json({ message: "권한이 없습니다." }, { status: 403 });
  const clientId = Number((await params).id);
  const client = Number.isInteger(clientId) ? await prisma.client.findUnique({ where: { id: clientId, deletedAt: null }, select: { bizNo: true } }) : null;
  if (!client) return Response.json({ message: "거래처를 찾을 수 없습니다." }, { status: 404 });
  if (Number(req.headers.get("content-length")) > DOC_MAX + 1024 * 1024) return Response.json({ message: `${DOC_MAX / 1024 / 1024}MB 이하 파일만 읽을 수 있습니다.` }, { status: 413 });
  const fd = await req.formData();
  const f = fd.get("file");
  if (!(f instanceof File) || !f.size) return Response.json({ message: "파일을 선택해 주세요." }, { status: 400 });
  if (!DOC_EXTS.includes(path.extname(f.name).toLowerCase())) return Response.json({ message: "PDF·PNG·JPG 파일만 읽을 수 있습니다." }, { status: 400 });
  if (f.size > DOC_MAX) return Response.json({ message: `${DOC_MAX / 1024 / 1024}MB 이하 파일만 읽을 수 있습니다.` }, { status: 400 });
  const y = Number(fd.get("year"));
  try {
    const r = await readDoc(f.name, await f.arrayBuffer(), y >= 2000 && y <= 2100 ? y : undefined);
    const existing = (await prisma.financialStatement.findMany({ where: { clientId }, select: { year: true } })).map((s) => s.year);
    // 문서에 적힌 사업자번호가 이 거래처와 다르면 다른 회사 문서일 수 있어 알려 줍니다.
    const own = digits(client.bizNo ?? "");
    const found = r.bizNos.map(digits);
    const others = found.filter((b) => b !== own).length
      ? await prisma.client.findMany({ where: { bizNo: { in: found.filter((b) => b !== own) }, deletedAt: null }, select: { id: true, name: true, code: true, bizNo: true }, take: 5 })
      : [];
    return Response.json({
      fileName: f.name, kind: r.kind, pages: r.pages, text: r.text, masked: r.masked,
      ...r.fs, existing, bizNos: r.bizNos, ownMatch: !!own && found.includes(own), others,
    });
  } catch (e) {
    if (e instanceof DocError) return Response.json({ message: e.message }, { status: 400 });
    console.error(e);
    return Response.json({ message: "파일을 읽을 수 없습니다. 암호가 걸려 있거나 손상된 파일인지 확인해 주세요." }, { status: 400 });
  }
}

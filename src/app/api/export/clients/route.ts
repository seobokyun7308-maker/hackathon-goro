import { audit } from "@/lib/audit";
import { getUser } from "@/lib/auth";
import { can, fmtBiz, TAX, TAX_TYPES } from "@/lib/const";
import { getClientRows } from "@/lib/queries";
import { sheetResponse } from "@/lib/sheet";

export async function POST(req: Request) {
  const u = await getUser();
  if (!u || !can(u.role, "excel.export")) return new Response("권한이 없습니다.", { status: 403 });
  const ids = String((await req.formData()).get("ids") ?? "").split(",").map(Number);
  const by = new Map((await getClientRows(u.id)).map((c) => [c.id, c]));
  const rows = ids.flatMap((id) => by.get(id) ?? []);
  await audit(u.name, "엑셀 다운로드", "client", `거래처 ${rows.length}건`);
  return sheetResponse("거래처목록",
    ["거래처코드", "상호명", "사업자등록번호", "대표자명", "구분", "과세유형", "전화번호", "휴대전화", "담당직원", "기장여부", ...TAX_TYPES.map((t) => TAX[t]), "최근상담일", "특이사항", "거래상태", "사업장주소"],
    rows.map((c) => [c.code, c.name, fmtBiz(c.bizNo), c.ceo, c.entity, c.taxKind, c.phone, c.mobile, c.staff, c.bookkeeping === null ? "미확인" : c.bookkeeping ? "기장" : "비기장", ...TAX_TYPES.map((t) => c.st[t]), c.lastConsult, c.note?.title ?? null, c.status, c.address]));
}

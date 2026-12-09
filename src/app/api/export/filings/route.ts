import { audit } from "@/lib/audit";
import { getUser } from "@/lib/auth";
import { can, fmtBiz, TAX } from "@/lib/const";
import { filingQuery, getFilings } from "@/lib/queries";
import { sheetResponse } from "@/lib/sheet";

export async function GET(req: Request) {
  const u = await getUser();
  if (!u || !can(u.role, "excel.export")) return new Response("권한이 없습니다.", { status: 403 });
  const rows = await getFilings(filingQuery(Object.fromEntries(new URL(req.url).searchParams)));
  await audit(u.name, "엑셀 다운로드", "filing", `신고 ${rows.length}건`);
  return sheetResponse("신고현황",
    ["거래처코드", "거래처명", "사업자등록번호", "신고종류", "귀속연도", "과세기간", "신고구분", "신고예정일", "내부마감일", "신고일", "담당자", "상태", "비고"],
    rows.map((f) => [f.code, f.client, fmtBiz(f.bizNo), TAX[f.taxType], f.year, f.period, f.kind, f.dueDate, f.internalDue, f.filedDate, f.assignee, f.status, f.note]));
}

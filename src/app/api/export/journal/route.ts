import { audit } from "@/lib/audit";
import { getUser } from "@/lib/auth";
import { groupOf } from "@/lib/books";
import { can, isDate, today } from "@/lib/const";
import { prisma } from "@/lib/prisma";
import { sheetResponse } from "@/lib/sheet";

export async function GET(req: Request) {
  const u = await getUser();
  if (!u || !can(u.role, "excel.export")) return new Response("권한이 없습니다.", { status: 403 });
  const sp = new URL(req.url).searchParams, y = today().slice(0, 4);
  const from = isDate(sp.get("from") ?? "") ? sp.get("from")! : `${y}-01-01`, to = isDate(sp.get("to") ?? "") ? sp.get("to")! : `${y}-12-31`;
  const clientId = Number(sp.get("client")) || undefined;
  const list = await prisma.journalEntry.findMany({
    where: { clientId, client: { deletedAt: null }, date: { gte: from, lte: to } },
    include: { lines: { orderBy: { seq: "asc" } }, client: { select: { code: true, name: true } } }, orderBy: [{ date: "asc" }, { id: "asc" }],
  });
  await audit(u.name, "엑셀 다운로드", "journal", `분개 ${list.length}건 (${from}~${to})`, { clientId });
  return sheetResponse("분개장",
    ["일자", "전표번호", "거래처코드", "거래처명", "줄", "구분", "계정과목", "차변", "대변", "거래처(상대)", "적요", "전표 메모"],
    list.flatMap((e) => e.lines.map((l) => [e.date, e.id, e.client.code, e.client.name, l.seq, groupOf(l.account) ?? "", l.account, l.debit || null, l.credit || null, l.partner, l.desc, e.memo])));
}

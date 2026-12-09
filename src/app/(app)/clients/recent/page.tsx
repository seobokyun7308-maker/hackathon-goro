import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// 사이드바 '거래처 상세정보': 마지막으로 본 거래처를 엽니다.
export default async function Page() {
  const u = await requireUser();
  const r = await prisma.recentView.findFirst({ where: { userId: u.id, client: { deletedAt: null } }, orderBy: { viewedAt: "desc" } });
  redirect(r ? `/clients/${r.clientId}` : "/clients");
}

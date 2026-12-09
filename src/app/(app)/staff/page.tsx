import { StaffTable } from "@/components/staff-table";
import { Card, Head } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/const";
import { prisma } from "@/lib/prisma";
import { getFilings, getStaff } from "@/lib/queries";

export default async function Page() {
  const u = await requireUser();
  const [staff, list, open] = await Promise.all([getStaff(), prisma.client.findMany({ where: { deletedAt: null }, include: { assignment: { include: { user: { select: { name: true } } } } }, orderBy: { name: "asc" } }), getFilings({ group: "undone" })]);
  const rows = list.map((c) => ({ id: c.id, name: c.name, code: c.code, entity: c.entity, staffId: c.assignment?.userId ?? null, staff: c.assignment?.user.name ?? null }));
  return <>
    <Head title="담당자 관리" desc="거래처별 담당 직원을 한 번에 바꿀 수 있습니다." />
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{[...staff, { id: null, name: "미지정" }].map((s) => <div key={s.id ?? 0} className="card p-3"><b>{s.name}</b><p className="text-sm text-slate-500">거래처 {rows.filter((r) => r.staffId === s.id).length}곳 · 미완료 신고 {open.filter((f) => f.assigneeId === s.id).length}건</p></div>)}</div>
      <Card title="거래처 담당 배정" pad={false}><StaffTable rows={rows} staff={staff} editable={can(u.role, "client.edit")} /></Card>
    </div>
  </>;
}

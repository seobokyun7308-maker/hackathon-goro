import Link from "next/link";
import { ConsultButton, ConsultList, MemoList } from "@/components/records";
import { Card, Head, Options, toOpts } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { can, textMatch, today } from "@/lib/const";
import { prisma } from "@/lib/prisma";
import { getAlerts, getClientOptions, getStaff } from "@/lib/queries";

const VIEWS = [["", "전체"], ["open", "미처리"], ["follow", "후속 조치 예정"], ["memo", "메모"]];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser();
  const { view = "", q = "", user = "", order = "desc" } = await searchParams;
  const [staff, clients, alerts] = await Promise.all([getStaff(), getClientOptions(), getAlerts()]);
  const editable = can(u.role, "consult.edit");
  const who = { user: { select: { name: true } }, client: { select: { name: true } } };
  const dir = order === "asc" ? "asc" as const : "desc" as const;
  const consults = view === "memo" ? [] : (await prisma.consultation.findMany({
    where: {
      deletedAt: null, client: { deletedAt: null }, userId: Number(user) || undefined,
      ...(view === "open" ? { status: { not: "처리완료" } } : view === "follow" ? { status: { not: "처리완료" }, nextDate: { not: null } } : {}),
    },
    include: { ...who, history: { orderBy: { id: "desc" } } }, orderBy: view === "follow" ? { nextDate: "asc" } : [{ date: dir }, { id: dir }],
  })).filter((c) => !q || [c.content, c.request, c.action, c.followUp, c.client.name].some((v) => textMatch(v, q)));
  const memos = view !== "memo" ? [] : (await prisma.clientMemo.findMany({ where: { client: { deletedAt: null }, userId: Number(user) || undefined }, include: who, orderBy: { updatedAt: dir } })).filter((m) => !q || textMatch(m.content, q) || textMatch(m.client.name, q));
  const due = alerts.follow.filter((f) => f.nextDate! <= today());
  return <>
    <Head title="상담 및 메모">{editable && <ConsultButton clientId={null} clients={clients} staff={staff} me={u.id} />}</Head>
    {due.length > 0 && <p className="mb-3 rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">오늘까지 연락해야 할 거래처: {due.map((f) => <Link key={f.id} prefetch={false} className="mr-2 font-semibold underline" href={`/clients/${f.clientId}?tab=consult`}>{f.client.name} ({f.nextDate})</Link>)}</p>}
    <form className="card mb-3 flex flex-wrap gap-2 p-3">
      <select name="view" className="input input-auto" aria-label="보기" defaultValue={view}><Options options={VIEWS.map(([value, label]) => ({ value, label }))} /></select>
      <select name="user" className="input input-auto" aria-label="상담자" defaultValue={user}><Options empty="상담자 전체" options={toOpts(staff)} /></select>
      <select name="order" className="input input-auto" aria-label="정렬" defaultValue={order}><Options options={[{ value: "desc", label: "최신순" }, { value: "asc", label: "오래된순" }]} /></select>
      <input name="q" type="search" className="input w-auto flex-1" placeholder="상담내용·거래처 검색" defaultValue={q} /><button className="btn btn-primary">검색</button><Link href="/consultations" className="btn">초기화</Link>
    </form>
    {view === "memo" ? <Card title={`메모 ${memos.length}건`} pad={false}><MemoList list={memos} editable={editable} /></Card> : <Card title={`상담 ${consults.length}건`} pad={false}><ConsultList list={consults.slice(0, 200)} staff={staff} me={u.id} editable={editable} /></Card>}
  </>;
}

import Link from "next/link";
import { saveSchedule } from "@/app/actions/filings";
import { FilingTable, NewFiling } from "@/components/filings";
import { ModalForm } from "@/components/forms";
import { Card, Head, Input, Options, Text, toOpts } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { addDays, can, CLOSED, dday, isDate, isTaxType, TAX, TAX_TYPES, today, weekday } from "@/lib/const";
import { prisma } from "@/lib/prisma";
import { getAlerts, getClientOptions, getFilings, getStaff, type FilingRow } from "@/lib/queries";

const VIEWS = [["month", "월별"], ["week", "주간"], ["day", "일별"], ["type", "종류별"]];
const DAYS = "일월화수목금토";
const COLOR = { VAT: "bg-blue-100 text-blue-800", INCOME: "bg-emerald-100 text-emerald-800", CORP: "bg-purple-100 text-purple-800", WITHHOLD: "bg-orange-100 text-orange-800", STATEMENT: "bg-slate-200 text-slate-700" };
const isOpen = (f: FilingRow) => !CLOSED.includes(f.status);

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const view = VIEWS.some(([k]) => k === sp.view) ? sp.view! : "month", day = sp.date && isDate(sp.date) ? sp.date : today();
  const type = isTaxType(sp.type) ? sp.type : "", assignee = sp.assignee ?? "", t = today();
  const first = day.slice(0, 8) + "01", nextMonth = addDays(first, 31).slice(0, 8) + "01", prevMonth = addDays(first, -1).slice(0, 8) + "01";
  const week = addDays(day, -weekday(day)), gridStart = addDays(first, -weekday(first)), gridEnd = addDays(nextMonth, -1);
  const range = view === "month" ? { from: gridStart, to: addDays(gridEnd, 6 - weekday(gridEnd)) } : view === "week" ? { from: week, to: addDays(week, 6) } : view === "day" ? { from: day, to: day } : {};
  const [rows, staff, clients, alerts, schedules] = await Promise.all([
    getFilings({ type, assignee, ...range }), getStaff(), getClientOptions(), getAlerts(),
    prisma.taxSchedule.findMany({ where: { taxType: type || undefined }, include: { _count: { select: { filings: true } } }, orderBy: { dueDate: "desc" } }),
  ]);
  const editable = can(u.role, "filing.edit"), canPlan = can(u.role, "schedule.edit");
  const href = (p: Record<string, string>) => "/schedule?" + new URLSearchParams({ view, date: day, ...(type ? { type } : {}), ...(assignee ? { assignee } : {}), ...p });
  const step = view === "month" ? [prevMonth, nextMonth] : view === "week" ? [addDays(day, -7), addDays(day, 7)] : [addDays(day, -1), addDays(day, 1)];
  const on = (d: string) => rows.filter((r) => r.dueDate === d);
  const cells: string[] = [];
  if (view === "month" && range.from) for (let d = range.from; d <= range.to!; d = addDays(d, 1)) cells.push(d);

  return <>
    <Head title="세무신고 일정표">
      {alerts.late.length > 0 && <Link href="/filings?group=late" className="rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-sm font-semibold text-red-700">지연 {alerts.late.length}건</Link>}
      {alerts.soon.length > 0 && <Link href="/filings?group=soon" className="rounded-md border border-orange-200 bg-orange-50 px-3 py-1.5 text-sm font-semibold text-orange-700">마감 임박 {alerts.soon.length}건</Link>}
      {canPlan && <Link href="/schedule/new" className="btn">일정 자동 등록</Link>}{editable && <NewFiling staff={staff} clients={clients} />}
    </Head>
    <div className="card mb-3 flex flex-wrap items-center gap-2 p-3">
      {VIEWS.map(([k, l]) => <Link key={k} href={href({ view: k })} className={`btn ${k === view ? "btn-primary" : ""}`}>{l}</Link>)}
      {view !== "type" && <><Link className="btn" aria-label="이전" href={href({ date: step[0] })}>‹</Link><b>{view === "month" ? `${day.slice(0, 4)}년 ${Number(day.slice(5, 7))}월` : view === "week" ? `${week} ~ ${addDays(week, 6)}` : `${day} (${DAYS[weekday(day)]})`}</b><Link className="btn" aria-label="다음" href={href({ date: step[1] })}>›</Link><Link className="btn" href={href({ date: t })}>오늘</Link></>}
      <form className="ml-auto flex flex-wrap gap-2"><input type="hidden" name="view" value={view} /><input type="hidden" name="date" value={day} />
        <select name="type" className="input input-auto" aria-label="신고 종류" defaultValue={type}><Options empty="신고종류 전체" options={TAX_TYPES.map((x) => ({ value: x, label: TAX[x] }))} /></select>
        <select name="assignee" className="input input-auto" aria-label="담당자" defaultValue={assignee}><Options empty="담당자 전체" options={[...toOpts(staff), { value: "none", label: "미지정" }]} /></select><button className="btn">조회</button></form>
    </div>

    {view === "month" && <div className="card overflow-x-auto"><div className="grid min-w-[640px] grid-cols-7">
      {[...DAYS].map((d, i) => <div key={d} className={`border-b border-slate-200 bg-navy-50 py-1.5 text-center text-xs font-semibold ${i === 0 ? "text-red-600" : "text-navy-800"}`}>{d}</div>)}
      {cells.map((d) => {
        const list = on(d);
        return <div key={d} className={`min-h-24 border-b border-r border-slate-100 p-1 ${d.slice(0, 7) !== day.slice(0, 7) ? "bg-slate-50 opacity-60" : ""}`}>
          <Link href={href({ view: "day", date: d })} className={`inline-block rounded px-1 text-xs ${d === t ? "bg-navy-700 text-white" : weekday(d) === 0 ? "text-red-600" : "text-slate-600"}`}>{Number(d.slice(8))}</Link>
          {TAX_TYPES.map((x) => {
            const g = list.filter((f) => f.taxType === x), late = g.some((f) => f.late);
            return g.length > 0 && <Link key={x} href={href({ view: "day", date: d, type: x })} className={`mt-1 block rounded px-1.5 py-0.5 text-xs ${late ? "bg-red-600 text-white" : COLOR[x]}`}>{TAX[x]} {g.length - g.filter(isOpen).length}/{g.length}</Link>;
          })}
        </div>;
      })}
    </div></div>}
    {view === "week" && <div className="grid gap-2 md:grid-cols-7">{Array.from({ length: 7 }, (_, i) => addDays(week, i)).map((d) => {
      const list = on(d);
      return <div key={d} className={`card p-2 ${d === t ? "border-navy-600" : ""}`}><Link href={href({ view: "day", date: d })} className="mb-1 block text-xs font-bold">{d.slice(5)} ({DAYS[weekday(d)]}) {list.length > 0 && `${list.length}건`}</Link>
        {list.slice(0, 20).map((f) => <Link key={f.id} prefetch={false} href={`/clients/${f.clientId}`} title={`${f.client} ${f.status}`} className={`mb-1 block truncate rounded px-1.5 py-0.5 text-xs ${f.late ? "bg-red-600 text-white" : isOpen(f) ? COLOR[f.taxType] : "bg-green-50 text-green-700 line-through"}`}>{f.client} {TAX[f.taxType]}</Link>)}
        {list.length > 20 && <p className="text-xs text-slate-400">외 {list.length - 20}건</p>}</div>;
    })}</div>}
    {view === "day" && <Card title={`${day} 신고 ${rows.length}건`} pad={false}><FilingTable rows={rows} staff={staff} editable={editable} /></Card>}
    {view === "type" && <div className="space-y-3">{TAX_TYPES.filter((x) => !type || x === type).map((x) => { const g = rows.filter((f) => f.taxType === x && isOpen(f)); return <Card key={x} title={`${TAX[x]} 미완료 ${g.length}건`} pad={false}><FilingTable rows={g} staff={staff} editable={editable} /></Card>; })}</div>}

    <div className="mt-3"><Card title="공통 신고일정 (법정기한 · 내부마감)" pad={false}>
      {schedules.length ? <table className="tbl"><thead><tr>{["신고종류", "귀속", "구분", "법정 신고기한", "남은 기간", "내부 마감일", "거래처", "비고", ""].map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{schedules.map((s) => <tr key={s.id}>
        <td>{isTaxType(s.taxType) && TAX[s.taxType]}</td><td>{s.year} {s.period}</td><td>{s.kind}</td><td className="tabular-nums">{s.dueDate}</td><td>{dday(s.dueDate)}</td><td className="tabular-nums">{s.internalDue ?? "-"}</td><td>{s._count.filings}곳</td><td>{s.note}</td>
        <td>{canPlan && <ModalForm label="기한 변경" className="btn btn-sm" title="신고기한 변경" action={saveSchedule.bind(null, s.id)}><p className="col-span-full text-sm text-slate-500">아직 끝나지 않은 신고의 날짜도 함께 바뀝니다. 개별로 수정한 신고는 유지됩니다.</p><Input label="법정 신고기한" name="dueDate" type="date" required defaultValue={s.dueDate} /><Input label="내부 마감일" name="internalDue" type="date" defaultValue={s.internalDue ?? ""} /><Text label="비고" name="note" rows={2} defaultValue={s.note ?? ""} /></ModalForm>}</td></tr>)}</tbody></table>
        : <p className="empty">등록된 일정이 없습니다. &lsquo;일정 자동 등록&rsquo;으로 거래처별 신고를 한 번에 만드세요.</p>}
    </Card></div>
  </>;
}

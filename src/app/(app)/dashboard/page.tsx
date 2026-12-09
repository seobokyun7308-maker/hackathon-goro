import Link from "next/link";
import { FilingTable } from "@/components/filings";
import { Card, Head } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { can, TAX, TAX_TYPES } from "@/lib/const";
import { prisma } from "@/lib/prisma";
import { getFilings, getStaff, stats } from "@/lib/queries";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser();
  const raw = (await searchParams).due ?? "", due = /^\d{4}(-\d{2})?$/.test(raw) ? raw : "";
  const [rows, staff, clients] = await Promise.all([getFilings({ due }), getStaff(), prisma.client.count({ where: { deletedAt: null } })]);
  const href = (p: Record<string, string>) => "/filings?" + new URLSearchParams({ ...(due ? { due } : {}), ...p });
  const by = TAX_TYPES.map((t) => ({ t, s: stats(rows.filter((r) => r.taxType === t)) }));
  const all = stats(rows), open = rows.filter((r) => r.status !== "해당없음");
  return <>
    <Head title="업무진행 현황판" desc="숫자를 누르면 해당 거래처 목록이 열립니다. '해당없음'은 대상에서 제외됩니다.">
      <form className="flex items-center gap-2"><label className="text-sm text-slate-500">신고예정 월 <input type="month" name="due" className="input input-auto" defaultValue={due.length === 7 ? due : ""} /></label><button className="btn btn-primary">조회</button><Link className="btn" href="/dashboard">전체 기간</Link></form>
    </Head>
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {[["전체 거래처", clients, "/clients", "곳"], ["신고 대상", all.target, href({ group: "target" }), "건"], ["완료", all.done, href({ group: "done" }), "건"], ["미완료", all.undone, href({ group: "undone" }), "건"], ["지연", all.late, href({ group: "late" }), "건"]].map(([l, n, h, unit]) =>
          <Link key={l} href={String(h)} className="card p-4 hover:border-navy-600"><p className="text-xs text-slate-500">{l}</p><p className={`text-2xl font-bold ${l === "지연" && n ? "text-red-600" : "text-navy-900"}`}>{n}<span className="ml-0.5 text-sm font-normal">{unit}</span></p></Link>)}
      </div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">{by.map(({ t, s }) => (
        <section key={t} className="card p-4">
          <h2 className="h2 mb-2">{TAX[t]}</h2>
          <div className="grid grid-cols-3 text-center">{[["대상", s.target, "target"], ["완료", s.done, "done"], ["미완료", s.undone, "undone"]].map(([l, n, g]) =>
            <Link key={l} href={href({ type: t, group: String(g) })} className="rounded py-1 hover:bg-navy-50"><p className="text-xs text-slate-500">{l}</p><p className="text-xl font-bold text-navy-900">{n}</p></Link>)}</div>
          <p className="mt-1 text-xs text-slate-500">대상 거래처 {s.clients}곳</p>
        </section>))}</div>
      <Card title="신고 종류별 진행률" pad={false}>
        <table className="tbl"><thead><tr>{["신고 종류", "전체 대상", "자료수집", "작업중", "검토중", "신고완료", "제출완료", "미완료", "지연", "진행률"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{by.map(({ t, s }) => {
            const cells: [number, Record<string, string>][] = [[s.target, { group: "target" }], [s.collect, { status: "자료수집중" }], [s.work, { status: "작업중" }], [s.review, { status: "검토중" }], [s.filed, { status: "신고완료" }], [s.submitted, { status: "제출완료" }], [s.undone, { group: "undone" }], [s.late, { group: "late" }]];
            return <tr key={t}><td className="font-medium">{TAX[t]}</td>{cells.map(([n, p], i) => <td key={i}>{n ? <Link className={`link ${i === 7 ? "!text-red-600" : ""}`} href={href({ type: t, ...p })}>{n}</Link> : <span className="text-slate-300">0</span>}</td>)}
              <td><div className="flex items-center gap-2"><div className="h-2 w-32 overflow-hidden rounded bg-slate-100"><div className="h-full bg-green-600" style={{ width: `${s.rate}%` }} /></div>{s.target ? `${s.rate}%` : "-"}</div></td></tr>;
          })}</tbody></table>
      </Card>
      <Card title={`상세 업무 현황 ${open.length}건`} pad={false}>
        {open.length ? <FilingTable rows={open} staff={staff} editable={can(u.role, "filing.edit")} /> : <p className="empty">등록된 신고가 없습니다. {can(u.role, "schedule.edit") && <Link className="link" href="/schedule/new">신고일정 자동 등록</Link>}으로 시작하세요.</p>}
      </Card>
    </div>
  </>;
}

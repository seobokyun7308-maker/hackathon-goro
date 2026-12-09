import Link from "next/link";
import { FilingTable, NewFiling } from "@/components/filings";
import { Card, Head, Options, toOpts } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { can, isTaxType, STATUSES, TAX, TAX_TYPES } from "@/lib/const";
import { prisma } from "@/lib/prisma";
import { filingQuery, getClientOptions, getFilings, getStaff } from "@/lib/queries";

const GROUPS = [["target", "신고 대상"], ["undone", "미완료"], ["done", "완료"], ["late", "지연"], ["soon", "마감 임박"]].map(([value, label]) => ({ value, label }));

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser();
  const q = filingQuery(await searchParams);
  const [rows, staff, clients, years] = await Promise.all([getFilings(q), getStaff(), getClientOptions(), prisma.taxFiling.findMany({ distinct: ["year"], select: { year: true }, orderBy: { year: "desc" } })]);
  return <>
    <Head title="세무신고 이력">
      {can(u.role, "excel.export") && <a className="btn" href={"/api/export/filings?" + new URLSearchParams(q)}>엑셀 다운로드</a>}
      {can(u.role, "filing.edit") && <NewFiling staff={staff} clients={clients} taxType={isTaxType(q.type) ? q.type : undefined} />}
    </Head>
    <form className="card mb-3 flex flex-wrap gap-2 p-3">
      <select name="type" className="input input-auto" aria-label="신고 종류" defaultValue={q.type ?? ""}><Options empty="신고종류 전체" options={TAX_TYPES.map((t) => ({ value: t, label: TAX[t] }))} /></select>
      <select name="year" className="input input-auto" aria-label="귀속연도" defaultValue={q.year ?? ""}><Options empty="귀속연도 전체" options={years.map((y) => ({ value: y.year, label: `${y.year}년` }))} /></select>
      <select name="group" className="input input-auto" aria-label="진행 구분" defaultValue={q.group ?? ""}><Options empty="진행 전체" options={GROUPS} /></select>
      <select name="status" className="input input-auto" aria-label="상태" defaultValue={q.status ?? ""}><Options empty="상태 전체" options={STATUSES} /></select>
      <select name="assignee" className="input input-auto" aria-label="담당자" defaultValue={q.assignee ?? ""}><Options empty="담당자 전체" options={[...toOpts(staff), { value: "none", label: "미지정" }]} /></select>
      <input type="month" name="due" className="input input-auto" aria-label="신고예정 월" defaultValue={q.due?.length === 7 ? q.due : ""} />
      <input name="q" type="search" className="input w-auto flex-1" placeholder="거래처·사업자번호·대표자" defaultValue={q.q ?? ""} /><button className="btn btn-primary">검색</button><Link href="/filings" className="btn">초기화</Link>
    </form>
    <Card title={`신고 ${rows.length}건`} pad={false}><FilingTable key={JSON.stringify(q)} rows={rows} staff={staff} editable={can(u.role, "filing.edit")} /></Card>
  </>;
}

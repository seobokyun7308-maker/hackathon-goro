import Link from "next/link";
import { notFound } from "next/navigation";
import { FilingTable, NewFiling } from "@/components/filings";
import { Badge, Card, Head } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { computeFs, findings, won, type FsData } from "@/lib/books";
import { can, CLOSED, DONE, eligible, KINDS, PERIODS, today, type TaxType } from "@/lib/const";
import { prisma } from "@/lib/prisma";
import { getClientOptions, getFilings, getSoonDays, getStaff, stats, type FilingRow } from "@/lib/queries";

/** 주소 → 세목 */
const SLUG: Record<string, TaxType> = { income: "INCOME", corp: "CORP", withhold: "WITHHOLD", statement: "STATEMENT", vat: "VAT" };
const INFO: Record<TaxType, { title: string; desc: string; target: string }> = {
  INCOME: { title: "종합소득세", desc: "개인사업자 · 귀속연도 다음 해 5월 31일까지 (성실신고확인대상은 6월 30일)", target: "개인사업자 (대표자 1명당 1건)" },
  CORP: { title: "법인세", desc: "법인 · 12월 결산법인은 다음 해 3월 31일까지 · 중간예납 8월 31일", target: "법인" },
  WITHHOLD: { title: "원천세", desc: "매월 납부: 지급한 달의 다음 달 10일 · 반기별 납부: 7월 10일 / 다음 해 1월 10일", target: "원천세 대상으로 표시된 거래처" },
  STATEMENT: { title: "지급명세서", desc: "근로·사업·퇴직: 다음 해 3월 10일 · 기타·이자배당: 2월 말일 · 일용근로·간이(사업·기타): 매월 다음 달 말일 · 간이(근로): 반기 다음 달 말일", target: "원천세 대상으로 표시된 거래처" },
  VAT: { title: "부가가치세", desc: "1기 예정 4/25 · 1기 확정 7/25 · 2기 예정 10/25 · 2기 확정 1/25", target: "과세사업자" },
};
const GROUPS = [["", "전체"], ["undone", "미완료"], ["late", "지연"], ["soon", "마감 임박"], ["done", "완료"]] as const;

const shown = (f: FilingRow) => (f.late && f.status !== "지연" ? "지연" : f.status);

export default async function Page({ params, searchParams }: { params: Promise<{ type: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser();
  const type = SLUG[(await params).type];
  if (!type) notFound();
  const sp = await searchParams, info = INFO[type], slug = (await params).type;
  const yearsRaw = await prisma.taxFiling.findMany({ where: { taxType: type }, distinct: ["year"], select: { year: true }, orderBy: { year: "desc" } });
  const thisYear = Number(today().slice(0, 4));
  const year = Number(sp.year) || yearsRaw[0]?.year || (type === "INCOME" || type === "CORP" ? thisYear - 1 : thisYear);
  const years = [...new Set([thisYear, thisYear - 1, ...yearsRaw.map((y) => y.year)])].sort((a, b) => b - a);
  const group = GROUPS.find(([g]) => g === sp.group)?.[0] ?? "";
  const pick = sp.pick ?? ""; // 현황표에서 고른 칸 (월 또는 명세서 종류)

  const [all, staff, clientOpts, clients, soonDays] = await Promise.all([
    getFilings({ type, year: String(year) }), getStaff(), getClientOptions(),
    prisma.client.findMany({ where: { deletedAt: null, status: "거래중" }, orderBy: { name: "asc" } }),
    getSoonDays(),
  ]);
  const st = stats(all);
  const t = today(), soonEnd = new Date(Date.parse(t) + soonDays * 864e5).toISOString().slice(0, 10);
  const inGroup = (f: FilingRow) => {
    const open = !CLOSED.includes(f.status);
    return group === "" ? true : group === "done" ? DONE.includes(f.status) : group === "undone" ? open : group === "late" ? f.late : open && !!f.dueDate && f.dueDate >= t && f.dueDate <= soonEnd;
  };
  const inPick = (f: FilingRow) => !pick || (type === "STATEMENT" ? f.kind === pick : f.period === pick);
  const rows = all.filter((f) => inGroup(f) && inPick(f));

  // 신고 대상인데 이 연도 신고가 하나도 없는 거래처
  const has = new Set(all.map((f) => f.clientId));
  const owners = new Set(clients.filter((c) => c.ownerGroup && has.has(c.id)).map((c) => c.ownerGroup!));
  const targets = clients.filter((c) => eligible(c, type, PERIODS[type][0]) || (type === "VAT" && eligible(c, type, "간이(연간)")));
  const missing = targets.filter((c) => !has.has(c.id) && !(type === "INCOME" && c.ownerGroup && owners.has(c.ownerGroup)));
  const unknown = type === "WITHHOLD" || type === "STATEMENT" ? clients.filter((c) => c.withholding === null).length : type === "VAT" ? clients.filter((c) => !c.taxKind).length : clients.filter((c) => !c.entity).length;

  const qs = (p: Record<string, string>) => `/tax/${slug}?` + new URLSearchParams({ year: String(year), ...(group ? { group } : {}), ...(pick ? { pick } : {}), ...p });
  const genPeriod = type === "WITHHOLD" ? `${Math.max(1, Number(today().slice(5, 7)) - 1)}월` : PERIODS[type][0];
  const cards: [string, number | string, string, string?][] = [
    ["신고 대상", st.target, "", "건"], ["완료", st.done, "done", "건"], ["미완료", st.undone, "undone", "건"],
    ["지연", st.late, "late", "건"], ["진행률", `${st.rate}%`, ""], ["미등록 대상", missing.length, "", "곳"],
  ];

  return <>
    <Head title={info.title} desc={info.desc}>
      {can(u.role, "schedule.edit") && <Link className="btn" href={`/schedule/new?type=${type}&year=${year}&period=${encodeURIComponent(genPeriod)}`}>대상 일괄 등록</Link>}
      {can(u.role, "excel.export") && <a className="btn" href={`/api/export/filings?type=${type}&year=${year}`}>엑셀 다운로드</a>}
      {can(u.role, "filing.edit") && <NewFiling staff={staff} clients={clientOpts} taxType={type} />}
    </Head>

    <div className="mb-3 flex flex-wrap items-center gap-1">
      <span className="mr-1 text-sm text-slate-500">귀속연도</span>
      {years.map((y) => <Link key={y} href={`/tax/${slug}?year=${y}`} className={`btn btn-sm ${y === year ? "btn-primary" : ""}`}>{y}년</Link>)}
    </div>

    <div className="mb-3 grid grid-cols-3 gap-2 lg:grid-cols-6">
      {cards.map(([l, v, g, unit]) => {
        const body = <><p className="text-xs text-slate-500">{l}</p><p className={`text-xl font-bold tabular-nums ${l === "지연" && Number(v) > 0 ? "text-red-600" : "text-navy-900"}`}>{v}<span className="ml-0.5 text-sm font-normal text-slate-400">{unit}</span></p></>;
        return g ? <Link key={l} href={qs({ group: g })} className={`card p-3 hover:border-navy-600 ${group === g ? "border-navy-600" : ""}`}>{body}</Link>
          : <div key={l} className="card p-3">{body}</div>;
      })}
    </div>

    {type === "WITHHOLD" && <MonthGrid rows={all} year={year} pick={pick} qs={qs} />}
    {type === "STATEMENT" && <KindGrid rows={all} pick={pick} qs={qs} />}
    {type === "CORP" && <CorpBooks rows={all} year={year} />}
    {type === "INCOME" && <Owners clients={clients} rows={all} />}

    <Card title={`${info.title} ${year}년 신고 ${rows.length}건${pick ? ` · ${pick}` : ""}`} pad={false}
      right={<span className="flex flex-wrap gap-1">{GROUPS.map(([g, l]) => <Link key={g} href={qs({ group: g })} className={`btn btn-sm ${group === g ? "btn-primary" : ""}`}>{l}</Link>)}{pick && <Link href={`/tax/${slug}?year=${year}${group ? `&group=${group}` : ""}`} className="btn btn-sm">‘{pick}’ 해제</Link>}</span>}>
      <FilingTable key={`${year}${group}${pick}`} rows={rows} staff={staff} editable={can(u.role, "filing.edit")} />
    </Card>

    <Card title={`미등록 대상 ${missing.length}곳`} right={<span className="text-xs text-slate-500">대상 기준: {info.target}</span>}>
      {missing.length ? <>
        <p className="mb-2 text-sm text-slate-600">{year}년 {info.title} 신고가 등록되지 않은 거래처입니다.{can(u.role, "schedule.edit") && <> <Link className="link" href={`/schedule/new?type=${type}&year=${year}&period=${encodeURIComponent(genPeriod)}`}>대상 일괄 등록</Link>에서 한 번에 만들 수 있습니다.</>}</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">{missing.slice(0, 200).map((c) => <li key={c.id}><Link className="link" prefetch={false} href={`/clients/${c.id}?tab=filings`}>{c.name}</Link> <span className="text-xs text-slate-400">{c.code}</span></li>)}</ul>
      </> : <p className="text-sm text-slate-500">빠진 거래처가 없습니다.</p>}
      {unknown > 0 && <p className="mt-2 text-xs text-amber-700">※ {type === "WITHHOLD" || type === "STATEMENT" ? "원천세 대상 여부가" : type === "VAT" ? "과세유형이" : "법인/개인 구분이"} 비어 있는 거래처 {unknown}곳은 대상에서 빠져 있습니다. 거래처 기본정보에서 지정해 주세요.</p>}
    </Card>
  </>;
}

/** 원천세: 거래처 × 월 현황표 */
function MonthGrid({ rows, year, pick, qs }: { rows: FilingRow[]; year: number; pick: string; qs: (p: Record<string, string>) => string }) {
  const cols = PERIODS.WITHHOLD.filter((p) => /월$/.test(p) || rows.some((r) => r.period === p));
  const by = groupBy(rows);
  if (!by.length) return <Card title={`${year}년 월별 현황`}><p className="empty">등록된 원천세 신고가 없습니다.</p></Card>;
  return (
    <Card title={`${year}년 월별 현황 (${by.length}곳)`} pad={false} right={<span className="text-xs text-slate-500">칸을 누르면 그 달만 아래 목록에 표시</span>}>
      <table className="tbl text-center">
        <thead><tr><th className="text-left">거래처</th>{cols.map((c) => <th key={c} className="!px-1"><Link href={qs({ pick: pick === c ? "" : c })} className={pick === c ? "font-bold text-navy-700 underline" : ""}>{c}</Link></th>)}</tr></thead>
        <tbody>{by.map(([id, list]) => <tr key={id}>
          <td className="text-left"><Link className="link" prefetch={false} href={`/clients/${id}?tab=filings&type=WITHHOLD`}>{list[0].client}</Link></td>
          {cols.map((c) => { const f = list.find((x) => x.period === c); return <td key={c} className="!px-1">{f ? <Cell f={f} /> : <span className="text-slate-200">·</span>}</td>; })}
        </tr>)}</tbody>
      </table>
      <Legend />
    </Card>
  );
}

/** 지급명세서: 거래처 × 명세서 종류 현황표 */
function KindGrid({ rows, pick, qs }: { rows: FilingRow[]; pick: string; qs: (p: Record<string, string>) => string }) {
  const by = groupBy(rows);
  if (!by.length) return <Card title="종류별 현황"><p className="empty">등록된 지급명세서가 없습니다.</p></Card>;
  const kinds = KINDS.STATEMENT.filter((k) => rows.some((r) => r.kind === k));
  return (
    <Card title={`종류별 현황 (${by.length}곳)`} pad={false} right={<span className="text-xs text-slate-500">월·반기 제출은 ‘완료/전체’ 건수로 표시</span>}>
      <table className="tbl text-center">
        <thead><tr><th className="text-left">거래처</th>{kinds.map((k) => <th key={k}><Link href={qs({ pick: pick === k ? "" : k })} className={pick === k ? "font-bold text-navy-700 underline" : ""}>{k.replace("간이지급명세서", "간이")}</Link></th>)}</tr></thead>
        <tbody>{by.map(([id, list]) => <tr key={id}>
          <td className="text-left"><Link className="link" prefetch={false} href={`/clients/${id}?tab=filings&type=STATEMENT`}>{list[0].client}</Link></td>
          {kinds.map((k) => {
            const fs = list.filter((x) => x.kind === k);
            if (!fs.length) return <td key={k}><span className="text-slate-200">·</span></td>;
            if (fs.length === 1) return <td key={k}><Cell f={fs[0]} /></td>;
            const done = fs.filter((x) => DONE.includes(x.status) || x.status === "해당없음").length, late = fs.some((x) => x.late);
            return <td key={k} title={fs.map((x) => `${x.period} ${shown(x)}`).join("\n")}><span className={`text-xs font-semibold ${late ? "text-red-600" : done === fs.length ? "text-green-700" : "text-slate-600"}`}>{done}/{fs.length}{late && " 지연"}</span></td>;
          })}
        </tr>)}</tbody>
      </table>
      <Legend />
    </Card>
  );
}

/** 법인세: 결산(재무제표) 현황 */
async function CorpBooks({ rows, year }: { rows: FilingRow[]; year: number }) {
  const ids = [...new Set(rows.filter((r) => r.period === "연간").map((r) => r.clientId))];
  if (!ids.length) return null;
  const fs = await prisma.financialStatement.findMany({ where: { clientId: { in: ids }, year: { in: [year, year - 1] } } });
  const get = (id: number, y: number) => { const s = fs.find((x) => x.clientId === id && x.year === y); return s ? computeFs(JSON.parse(s.data) as FsData) : undefined; };
  return (
    <Card title={`${year} 사업연도 결산 현황`} pad={false} right={<span className="text-xs text-slate-500">재무제표 분석에 등록된 금액 기준</span>}>
      <table className="tbl">
        <thead><tr><th>법인</th><th>신고 상태</th><th className="text-right">매출액</th><th className="text-right">당기순이익</th><th className="text-right">자본총계</th><th>진단</th><th></th></tr></thead>
        <tbody>{ids.map((id) => {
          const f = rows.find((r) => r.clientId === id && r.period === "연간")!, cur = get(id, year), warn = cur ? findings(cur, get(id, year - 1)).filter((x) => x.level === "주의") : [];
          return <tr key={id}>
            <td><Link className="link" prefetch={false} href={`/clients/${id}`}>{f.client}</Link></td><td><Cell f={f} /></td>
            {cur ? <>
              <td className="text-right tabular-nums">{won(cur.sales)}</td>
              <td className={`text-right tabular-nums ${cur.netIncome < 0 ? "text-red-600" : ""}`}>{won(cur.netIncome)}</td>
              <td className={`text-right tabular-nums ${cur.equity < 0 ? "text-red-600" : ""}`}>{won(cur.equity)}</td>
              <td className="!whitespace-normal text-xs">{warn.length ? <span className="text-red-600">{warn.map((w) => w.text.split(/[:(]/)[0].trim()).join(", ")}</span> : <span className="text-green-700">주의 없음</span>}</td>
            </> : <td colSpan={4} className="text-sm text-slate-400">{year}년 재무제표 미등록</td>}
            <td className="text-right"><Link className="btn btn-sm" prefetch={false} href={`/analysis?client=${id}`}>재무분석</Link></td>
          </tr>;
        })}</tbody>
      </table>
    </Card>
  );
}

/** 종합소득세: 대표자가 같은 사업장 묶음 (사람 기준으로 1건 신고) */
function Owners({ clients, rows }: { clients: { id: number; name: string; ownerGroup: string | null }[]; rows: FilingRow[] }) {
  const groups = new Map<string, typeof clients>();
  for (const c of clients) if (c.ownerGroup) groups.set(c.ownerGroup, [...(groups.get(c.ownerGroup) ?? []), c]);
  const multi = [...groups.values()].filter((g) => g.length > 1);
  if (!multi.length) return null;
  return (
    <Card title={`대표자가 같은 사업장 ${multi.length}묶음`} right={<span className="text-xs text-slate-500">종합소득세는 사람 기준 1건 · 사업장 소득을 합산 신고</span>}>
      <ul className="space-y-1 text-sm">{multi.map((g) => {
        const f = rows.find((r) => g.some((c) => c.id === r.clientId));
        return <li key={g[0].id} className="flex flex-wrap items-center gap-2">
          {g.map((c, i) => <span key={c.id}>{i > 0 && <span className="mr-2 text-slate-300">+</span>}<Link className="link" prefetch={false} href={`/clients/${c.id}?tab=filings&type=INCOME`}>{c.name}</Link></span>)}
          <span className="text-slate-400">→</span>{f ? <><Cell f={f} /><span className="text-xs text-slate-500">({f.client}에 등록)</span></> : <span className="text-xs text-amber-700">신고 미등록</span>}
        </li>;
      })}</ul>
    </Card>
  );
}

function groupBy(rows: FilingRow[]) {
  const m = new Map<number, FilingRow[]>();
  for (const r of rows) m.set(r.clientId, [...(m.get(r.clientId) ?? []), r]);
  return [...m.entries()].sort((a, b) => a[1][0].client.localeCompare(b[1][0].client, "ko"));
}
function Cell({ f }: { f: FilingRow }) {
  return <span title={`${f.period} ${f.kind} · 기한 ${f.dueDate ?? "-"}${f.filedDate ? ` · 신고 ${f.filedDate}` : ""}`}><Badge>{shown(f)}</Badge></span>;
}
function Legend() {
  return <p className="px-4 py-2 text-xs text-slate-500">· 표시는 등록된 신고가 없는 칸입니다. 배지에 마우스를 올리면 기한과 신고일이 보입니다.</p>;
}

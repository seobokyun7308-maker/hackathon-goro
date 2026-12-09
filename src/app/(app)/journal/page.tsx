import Link from "next/link";
import { Fragment } from "react";
import { deleteEntry } from "@/app/actions/books";
import { JournalButton } from "@/components/books";
import { ActionButton } from "@/components/forms";
import { Card, Head, Options, toOpts } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { ACCOUNTS, ALL_ACCOUNTS, balanceOf, groupOf, GROUPS, PL_GROUPS, won } from "@/lib/books";
import { can, isDate, textMatch, today } from "@/lib/const";
import { prisma } from "@/lib/prisma";
import { getClientOptions } from "@/lib/queries";

const VIEWS = [["journal", "분개장"], ["ledger", "계정별원장"], ["trial", "합계잔액시산표"]] as const;
const LIMIT = 1000;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const y = today().slice(0, 4);
  const from = isDate(sp.from ?? "") ? sp.from! : `${y}-01-01`, to = isDate(sp.to ?? "") ? sp.to! : `${y}-12-31`;
  const clientId = Number(sp.client) || 0, account = ALL_ACCOUNTS.includes(sp.account ?? "") ? sp.account! : "";
  const view = VIEWS.find(([k]) => k === sp.view)?.[0] ?? "journal", q = (sp.q ?? "").trim();
  const clients = await getClientOptions();
  const client = clients.find((c) => c.id === clientId);
  const editable = can(u.role, "books.edit");
  const qs = (p: Record<string, string>) => "/journal?" + new URLSearchParams({ ...(clientId ? { client: String(clientId) } : {}), from, to, ...(account ? { account } : {}), view, ...p });

  return <>
    <Head title="분개장" desc="거래처별 전표 입력 · 계정별원장 · 합계잔액시산표">
      {editable && <JournalButton clients={clients} clientId={clientId || undefined} />}
      <a className="btn" href={`/api/export/journal?${new URLSearchParams({ ...(clientId ? { client: String(clientId) } : {}), from, to })}`}>엑셀 다운로드</a>
    </Head>
    <form className="card mb-3 flex flex-wrap items-end gap-2 p-3">
      <input type="hidden" name="view" value={view} />
      <label className="text-xs text-slate-500">거래처<select name="client" className="input input-auto block min-w-56" defaultValue={clientId || ""}><Options empty="전체 거래처" options={toOpts(clients)} /></select></label>
      <label className="text-xs text-slate-500">시작일<input type="date" name="from" className="input input-auto block" defaultValue={from} /></label>
      <label className="text-xs text-slate-500">종료일<input type="date" name="to" className="input input-auto block" defaultValue={to} /></label>
      <label className="text-xs text-slate-500">계정과목<select name="account" className="input input-auto block" defaultValue={account}><option value="">전체 계정</option>{GROUPS.map((g) => <optgroup key={g} label={g}>{ACCOUNTS[g].map((a) => <option key={a}>{a}</option>)}</optgroup>)}</select></label>
      <label className="flex-1 text-xs text-slate-500">검색<input type="search" name="q" className="input block" placeholder="메모·거래처·적요" defaultValue={q} /></label>
      <button className="btn btn-primary">조회</button><Link href="/journal" className="btn">초기화</Link>
    </form>
    <nav className="mb-3 flex gap-1 border-b border-slate-200">{VIEWS.map(([k, l]) => <Link key={k} href={qs({ view: k })} aria-current={view === k ? "page" : undefined} className={`border-b-2 px-4 py-2 text-sm ${view === k ? "border-navy-700 font-bold text-navy-800" : "border-transparent text-slate-500 hover:text-navy-700"}`}>{l}</Link>)}</nav>
    {view === "journal" && <JournalView {...{ clientId, from, to, account, q, editable, clients }} />}
    {view === "ledger" && (!client || !account
      ? <Card><p className="empty">계정별원장은 <b>거래처</b>와 <b>계정과목</b>을 고른 뒤 조회해 주세요.</p></Card>
      : <LedgerView {...{ clientId, from, to, account }} />)}
    {view === "trial" && (!client ? <Card><p className="empty">합계잔액시산표는 <b>거래처</b>를 고른 뒤 조회해 주세요.</p></Card> : <TrialView {...{ clientId, from, to, qs }} />)}
  </>;
}

async function JournalView({ clientId, from, to, account, q, editable, clients }: { clientId: number; from: string; to: string; account: string; q: string; editable: boolean; clients: { id: number; name: string; code: string | null }[] }) {
  const rows = (await prisma.journalEntry.findMany({
    where: { client: { deletedAt: null }, clientId: clientId || undefined, date: { gte: from, lte: to }, ...(account ? { lines: { some: { account } } } : {}) },
    include: { lines: { orderBy: { seq: "asc" } }, client: { select: { name: true } }, user: { select: { name: true } } },
    orderBy: [{ date: "asc" }, { id: "asc" }], take: LIMIT + 1,
  })).filter((e) => !q || textMatch(e.memo, q) || textMatch(e.client.name, q) || e.lines.some((l) => textMatch(l.partner, q) || textMatch(l.desc, q) || textMatch(l.account, q)));
  const more = rows.length > LIMIT, list = rows.slice(0, LIMIT);
  const dr = list.reduce((a, e) => a + e.lines.reduce((b, l) => b + l.debit, 0), 0);
  return (
    <Card title={`전표 ${list.length}건${more ? ` (앞 ${LIMIT}건만 표시 · 기간을 줄여 주세요)` : ""}`} right={<span className="text-sm text-slate-500">차변·대변 합계 {won(dr)}원</span>} pad={false}>
      {list.length ? <table className="tbl">
        <thead><tr><th>일자</th>{!clientId && <th>거래처</th>}<th>차변 계정</th><th className="text-right">차변 금액</th><th>대변 계정</th><th className="text-right">대변 금액</th><th>거래처 · 적요</th><th></th></tr></thead>
        {list.map((e) => (
          <tbody key={e.id} className="border-t-2 border-slate-200">
            {e.lines.map((l, i) => (
              <tr key={l.id} className={account && l.account === account ? "bg-amber-50" : ""}>
                {i === 0 && <td rowSpan={e.lines.length} className="align-top tabular-nums">{e.date}{e.memo && <p className="max-w-40 whitespace-normal text-xs text-slate-500">{e.memo}</p>}</td>}
                {i === 0 && !clientId && <td rowSpan={e.lines.length} className="align-top"><Link className="link" prefetch={false} href={`/journal?client=${e.clientId}&from=${from}&to=${to}`}>{e.client.name}</Link></td>}
                <td>{l.debit ? l.account : ""}</td><td className="text-right tabular-nums">{l.debit ? won(l.debit) : ""}</td>
                <td className="pl-6">{l.credit ? l.account : ""}</td><td className="text-right tabular-nums">{l.credit ? won(l.credit) : ""}</td>
                <td className="!whitespace-normal text-slate-600">{[l.partner, l.desc].filter(Boolean).join(" · ")}</td>
                {i === 0 && <td rowSpan={e.lines.length} className="whitespace-nowrap text-right align-top">
                  {editable && <JournalButton entry={{ id: e.id, clientId: e.clientId, date: e.date, memo: e.memo, lines: e.lines }} clients={clients} label="수정" className="btn btn-sm" />}{" "}
                  {editable && <ActionButton className="btn btn-sm btn-danger" confirm={`${e.date} 전표를 삭제할까요?`} action={deleteEntry.bind(null, e.id)}>삭제</ActionButton>}
                  <p className="mt-1 text-[11px] text-slate-400">{e.user?.name}</p>
                </td>}
              </tr>
            ))}
          </tbody>
        ))}
      </table> : <p className="empty">조회 기간에 분개가 없습니다.{editable && " 오른쪽 위 '분개 입력'으로 전표를 추가하세요."}</p>}
    </Card>
  );
}

/** 누적 잔액 */
function running<T>(list: T[], start: number, delta: (x: T) => number) {
  const out: { l: T; bal: number }[] = [];
  let b = start;
  for (const l of list) { b += delta(l); out.push({ l, bal: b }); }
  return out;
}

async function LedgerView({ clientId, from, to, account }: { clientId: number; from: string; to: string; account: string }) {
  const g = groupOf(account)!, pl = PL_GROUPS.includes(g);
  const lines = await prisma.journalLine.findMany({
    where: { account, entry: { clientId, date: { lte: to, ...(pl ? { gte: `${from.slice(0, 4)}-01-01` } : {}) } } },
    include: { entry: { select: { date: true, memo: true, id: true } } }, orderBy: [{ entry: { date: "asc" } }, { entryId: "asc" }, { seq: "asc" }],
  });
  const before = lines.filter((l) => l.entry.date < from), inRange = lines.filter((l) => l.entry.date >= from);
  const open = before.reduce((a, l) => a + balanceOf(g, l.debit, l.credit), 0);
  const rows = running(inRange, open, (l) => balanceOf(g, l.debit, l.credit));
  const bal = rows.at(-1)?.bal ?? open;
  const sd = inRange.reduce((a, l) => a + l.debit, 0), sc = inRange.reduce((a, l) => a + l.credit, 0);
  return (
    <Card title={`${account} 원장`} right={<span className="text-sm text-slate-500">{g} · 잔액 = {balanceOf(g, 1, 0) > 0 ? "차변 − 대변" : "대변 − 차변"}</span>} pad={false}>
      <table className="tbl">
        <thead><tr><th>일자</th><th>적요</th><th>거래처</th><th className="text-right">차변</th><th className="text-right">대변</th><th className="text-right">잔액</th></tr></thead>
        <tbody>
          <tr className="bg-slate-50 text-slate-600"><td>{from}</td><td colSpan={4}>{pl ? `${from.slice(0, 4)}년 1월 1일 ~ 시작일 전 누계` : "전기이월 (시작일 전 누계)"}</td><td className="text-right tabular-nums">{won(open)}</td></tr>
          {rows.map(({ l, bal: b }) => <tr key={l.id}><td className="tabular-nums">{l.entry.date}</td><td className="!whitespace-normal">{l.desc ?? l.entry.memo}</td><td>{l.partner}</td>
            <td className="text-right tabular-nums">{l.debit ? won(l.debit) : ""}</td><td className="text-right tabular-nums">{l.credit ? won(l.credit) : ""}</td><td className={`text-right tabular-nums ${b < 0 ? "text-red-600" : ""}`}>{won(b)}</td></tr>)}
          <tr className="bg-slate-50 font-semibold"><td colSpan={3}>기간 합계</td><td className="text-right tabular-nums">{won(sd)}</td><td className="text-right tabular-nums">{won(sc)}</td><td className="text-right tabular-nums">{won(bal)}</td></tr>
        </tbody>
      </table>
    </Card>
  );
}

async function TrialView({ clientId, from, to, qs }: { clientId: number; from: string; to: string; qs: (p: Record<string, string>) => string }) {
  const yStart = `${from.slice(0, 4)}-01-01`;
  const lines = await prisma.journalLine.findMany({ where: { entry: { clientId, date: { lte: to } } }, select: { account: true, debit: true, credit: true, entry: { select: { date: true } } } });
  const sums = new Map<string, { d: number; c: number }>();
  for (const l of lines) {
    const g = groupOf(l.account);
    if (!g || (PL_GROUPS.includes(g) && l.entry.date < yStart)) continue; // 손익 계정은 해당 연도만
    const s = sums.get(l.account) ?? { d: 0, c: 0 };
    s.d += l.debit; s.c += l.credit; sums.set(l.account, s);
  }
  const rows = GROUPS.flatMap((g) => ACCOUNTS[g].filter((a) => sums.has(a)).map((a) => {
    const s = sums.get(a)!, b = s.d - s.c;
    return { g, a, ...s, bd: b > 0 ? b : 0, bc: b < 0 ? -b : 0 };
  }));
  const t = rows.reduce((x, r) => ({ d: x.d + r.d, c: x.c + r.c, bd: x.bd + r.bd, bc: x.bc + r.bc }), { d: 0, c: 0, bd: 0, bc: 0 });
  const ok = t.d === t.c && t.bd === t.bc;
  return (
    <Card title={`합계잔액시산표 (${to} 현재)`} right={<span className={`text-sm font-semibold ${ok ? "text-green-700" : "text-red-600"}`}>{rows.length ? (ok ? "차대 일치" : "차대 불일치") : ""}</span>} pad={false}>
      {rows.length ? <table className="tbl">
        <thead><tr><th className="text-right">차변 잔액</th><th className="text-right">차변 합계</th><th className="text-center">계정과목</th><th className="text-right">대변 합계</th><th className="text-right">대변 잔액</th></tr></thead>
        <tbody>{rows.map((r, i) => <Fragment key={r.a}>
          {(i === 0 || rows[i - 1].g !== r.g) && <tr key={r.g} className="bg-slate-50"><td colSpan={5} className="text-xs font-semibold text-slate-500">{r.g}</td></tr>}
          <tr><td className="text-right tabular-nums">{r.bd ? won(r.bd) : ""}</td><td className="text-right tabular-nums">{won(r.d)}</td>
            <td className="text-center"><Link className="link" prefetch={false} href={qs({ view: "ledger", account: r.a })}>{r.a}</Link></td>
            <td className="text-right tabular-nums">{won(r.c)}</td><td className="text-right tabular-nums">{r.bc ? won(r.bc) : ""}</td></tr>
        </Fragment>)}
          <tr className="border-t-2 border-slate-300 font-bold"><td className="text-right tabular-nums">{won(t.bd)}</td><td className="text-right tabular-nums">{won(t.d)}</td><td className="text-center">합계</td><td className="text-right tabular-nums">{won(t.c)}</td><td className="text-right tabular-nums">{won(t.bc)}</td></tr>
        </tbody>
      </table> : <p className="empty">{to}까지 입력된 분개가 없습니다.</p>}
      <p className="px-4 py-2 text-xs text-slate-500">자산·부채·자본 계정은 {to}까지 전체 누계, 수익·비용 계정은 {from.slice(0, 4)}년 1월 1일부터 집계합니다. 계정과목을 누르면 원장으로 이동합니다.</p>
    </Card>
  );
}

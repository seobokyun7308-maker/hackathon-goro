import Link from "next/link";
import { deleteStatement } from "@/app/actions/books";
import { FromJournalButton, StatementButton, StatementImport } from "@/components/books";
import { DocImport } from "@/components/doc-import";
import { ActionButton } from "@/components/forms";
import { Badge, Card, Head, Options, toOpts } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { computeFs, findings, fmtRatio, FS_ROWS, fsWarnings, RATIOS, won, type Fs, type FsData, type Judge } from "@/lib/books";
import { can, dateTime } from "@/lib/const";
import { prisma } from "@/lib/prisma";
import { getClientOptions } from "@/lib/queries";

const JT: Record<Judge, string> = { 양호: "처리완료", 보통: "예정", 주의: "미처리" };
const KINDS = ["안정성", "수익성", "활동성", "성장성"] as const;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser();
  const clientId = Number((await searchParams).client) || 0;
  const clients = await getClientOptions();
  const client = clients.find((c) => c.id === clientId);
  const editable = can(u.role, "books.edit");
  const picker = (
    <form className="card mb-3 flex flex-wrap items-end gap-2 p-3">
      <label className="text-xs text-slate-500">거래처<select name="client" className="input input-auto block min-w-64" defaultValue={clientId || ""} required><Options empty="거래처 선택" options={toOpts(clients)} /></select></label>
      <button className="btn btn-primary">조회</button>
    </form>
  );

  if (!client) {
    const list = await prisma.financialStatement.findMany({ where: { client: { deletedAt: null } }, include: { client: { select: { name: true, code: true } } }, orderBy: [{ clientId: "asc" }, { year: "asc" }] });
    const by = new Map<number, typeof list>();
    for (const s of list) by.set(s.clientId, [...(by.get(s.clientId) ?? []), s]);
    return <>
      <Head title="재무제표 분석" desc="거래처별 재무상태표·손익계산서 요약과 재무비율 분석" />
      {picker}
      <Card title={`재무제표가 등록된 거래처 ${by.size}곳`} pad={false}>
        {by.size ? <table className="tbl"><thead><tr><th>거래처</th><th>등록 연도</th><th>최근 연도 진단</th></tr></thead><tbody>
          {[...by.values()].map((ss) => {
            const sorted = ss.map((s) => ({ year: s.year, f: computeFs(JSON.parse(s.data) as FsData) }));
            const last = sorted[sorted.length - 1], prev = sorted.find((x) => x.year === last.year - 1);
            const fx = findings(last.f, prev?.f).filter((x) => x.level === "주의");
            return <tr key={ss[0].clientId}><td><Link className="link" href={`/analysis?client=${ss[0].clientId}`}>{ss[0].client.name}</Link> <span className="text-xs text-slate-400">{ss[0].client.code}</span></td>
              <td>{ss.map((s) => s.year).join(", ")}</td>
              <td className="!whitespace-normal">{fx.length ? <span className="text-red-600">주의 {fx.length}건: {fx.map((x) => x.text.split(":")[0].split(" (")[0]).join(", ")}</span> : <span className="text-green-700">주의할 지표 없음</span>}</td></tr>;
          })}
        </tbody></table> : <p className="empty">아직 등록된 재무제표가 없습니다. 거래처를 고른 뒤 재무제표를 입력하거나 분개장에서 불러오세요.</p>}
      </Card>
    </>;
  }

  const [rows, jYears] = await Promise.all([
    prisma.financialStatement.findMany({ where: { clientId }, include: { user: { select: { name: true } } }, orderBy: { year: "asc" } }),
    prisma.journalEntry.findMany({ where: { clientId }, select: { date: true }, distinct: ["date"] }),
  ]);
  const years = [...new Set(jYears.map((e) => Number(e.date.slice(0, 4))))].sort((a, b) => b - a);
  const st = rows.slice(-5).map((s) => ({ ...s, raw: JSON.parse(s.data) as FsData, f: computeFs(JSON.parse(s.data) as FsData) }));
  const prevOf = (y: number): Fs | undefined => rows.filter((r) => r.year === y - 1).map((r) => computeFs(JSON.parse(r.data) as FsData))[0];
  const last = st[st.length - 1], lastPrev = last ? prevOf(last.year) : undefined;

  return <>
    <Head title={`재무제표 분석 · ${client.name}`} desc="금액 단위: 원 · 판단 기준은 일반적인 참고 기준이며 업종에 따라 다를 수 있습니다">
      {editable && <StatementButton clientId={clientId} label="재무제표 입력" />}
      {editable && <StatementImport clientId={clientId} />}
      {editable && <DocImport clientId={clientId} canBooks canMemo={can(u.role, "consult.edit")} className="btn" />}
      {editable && <FromJournalButton clientId={clientId} years={years} />}
      {st.length > 0 && <a className="btn" href={`/api/export/analysis?client=${clientId}`}>엑셀 다운로드</a>}
      <Link className="btn" href={`/clients/${clientId}`}>거래처 상세</Link>
    </Head>
    {picker}
    {!st.length ? <Card><p className="empty">등록된 재무제표가 없습니다. ‘엑셀 불러오기’로 세무사랑 재무제표 엑셀을 올리거나, ‘재무제표 입력’으로 금액을 옮겨 적거나, 분개장에 전표가 있으면 ‘분개장에서 불러오기’를 누르세요.</p></Card> : <>
      <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-5">
        {([["매출액", "sales"], ["영업이익", "opIncome"], ["당기순이익", "netIncome"]] as const).map(([l, k]) => {
          const v = last.f[k], p = lastPrev?.[k];
          const g = p ? ((v - p) / Math.abs(p)) * 100 : null;
          return <div key={k} className="card p-3"><p className="text-xs text-slate-500">{last.year}년 {l}</p><p className={`text-lg font-bold tabular-nums ${v < 0 ? "text-red-600" : "text-navy-900"}`}>{won(v)}</p>
            <p className="text-xs text-slate-500">{g == null ? "전년 자료 없음" : `전년 대비 ${g >= 0 ? "▲" : "▼"} ${fmtRatio(Math.abs(g), "%")}`}</p></div>;
        })}
        {(["debt", "current"] as const).map((k) => {
          const r = RATIOS.find((x) => x.key === k)!, v = r.calc(last.f, lastPrev), j = v != null && r.judge ? r.judge(v) : null;
          return <div key={k} className="card p-3"><p className="text-xs text-slate-500">{last.year}년 {r.label}</p><p className="text-lg font-bold tabular-nums text-navy-900">{k === "debt" && last.f.equity <= 0 ? "자본잠식" : fmtRatio(v, r.unit)}</p>{j && <Badge tone={JT[j]}>{j}</Badge>}</div>;
        })}
      </div>

      <Card title={`${last.year}년 진단`}>
        <ul className="space-y-1 text-sm">{findings(last.f, lastPrev).map((x, i) => <li key={i} className="flex gap-2"><Badge tone={JT[x.level]}>{x.level}</Badge><span>{x.text}</span></li>)}</ul>
        {fsWarnings(last.f).map((w) => <p key={w} className="mt-2 text-sm text-amber-700">⚠ 입력 확인: {w}</p>)}
      </Card>

      <div className="mt-3 grid items-start gap-3 2xl:grid-cols-2">
        <Card title="요약 재무제표" pad={false}>
          <table className="tbl">
            <thead><tr><th>항목</th>{st.map((s) => <th key={s.year} className="text-right">{s.year}년
              <p className="text-[11px] font-normal text-slate-400">{s.source}</p>
              {editable && <span className="mt-1 flex justify-end gap-1 font-normal">
                <StatementButton clientId={clientId} year={s.year} data={s.raw} note={s.note} label="수정" className="btn btn-sm" />
                <ActionButton className="btn btn-sm btn-danger" confirm={`${s.year}년 재무제표를 삭제할까요?`} action={deleteStatement.bind(null, s.id)}>삭제</ActionButton>
              </span>}
            </th>)}</tr></thead>
            <tbody>{FS_ROWS.map((r, i) => <tr key={r.key} className={`${r.sum ? "bg-slate-50 font-semibold" : ""} ${i > 0 && FS_ROWS[i - 1].part !== r.part ? "border-t-2 border-slate-300" : ""}`}>
              <td className={r.label.startsWith(" ") ? "pl-6 text-slate-500" : ""}>{r.label.trim()}</td>
              {st.map((s) => <td key={s.year} className={`text-right tabular-nums ${s.f[r.key] < 0 ? "text-red-600" : ""}`}>{won(s.f[r.key])}</td>)}
            </tr>)}</tbody>
          </table>
          <p className="px-4 py-2 text-xs text-slate-500">{st.map((s) => `${s.year}년: ${s.user?.name ?? "-"} ${dateTime(s.updatedAt)}${s.note ? ` · ${s.note}` : ""}`).join(" / ")}</p>
        </Card>

        <Card title="재무비율" pad={false}>
          <table className="tbl">
            <thead><tr><th>지표</th>{st.map((s) => <th key={s.year} className="text-right">{s.year}년</th>)}<th>계산식 · 판단 기준</th></tr></thead>
            <tbody>{KINDS.map((k) => [
              <tr key={k} className="bg-slate-50"><td colSpan={st.length + 2} className="text-xs font-semibold text-slate-500">{k}</td></tr>,
              ...RATIOS.filter((r) => r.kind === k).map((r) => <tr key={r.key}>
                <td>{r.label}</td>
                {st.map((s) => {
                  const v = r.calc(s.f, prevOf(s.year)), j = v != null && Number.isFinite(v) && r.judge ? r.judge(v) : null;
                  return <td key={s.year} className="text-right tabular-nums">{r.key === "debt" && s.f.equity <= 0 ? <span className="text-red-600">자본잠식</span> : fmtRatio(v, r.unit)}{j && j !== "보통" && <span className="ml-1"><Badge tone={JT[j]}>{j}</Badge></span>}</td>;
                })}
                <td className="!whitespace-normal text-xs text-slate-500">{r.formula}{r.basis && <><br />{r.basis}</>}</td>
              </tr>),
            ])}</tbody>
          </table>
          <p className="px-4 py-2 text-xs text-slate-500">성장성 지표는 바로 앞 연도 재무제표가 있어야 계산됩니다. ‘-’는 분모가 0이거나 자료가 없어 계산할 수 없는 경우입니다.</p>
        </Card>
      </div>
    </>}
  </>;
}

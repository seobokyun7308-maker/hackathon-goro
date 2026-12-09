"use client";
import { readJson } from "@/lib/http";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { importStatements, saveEntry, saveStatement, statementFromJournal } from "@/app/actions/books";
import { ACCOUNTS, computeFs, FS_INPUTS, FS_ROWS, fsWarnings, groupOf, GROUPS, parseAmount, won, type FsData, type FsKey } from "@/lib/books";
import { today } from "@/lib/const";
import { ActionForm, Modal } from "./forms";
import { Input, Options, Select, toOpts } from "./ui";

type Line = { account: string; debit: string; credit: string; partner: string; desc: string };
export type EntryView = { id: number; clientId: number; date: string; memo: string | null; lines: { account: string; debit: number; credit: number; partner: string | null; desc: string | null }[] };

const blank = (): Line => ({ account: "", debit: "", credit: "", partner: "", desc: "" });
const fmt = (v: string) => { const n = parseAmount(v); return n === null || n === 0 ? v.trim() === "0" ? "" : v : n.toLocaleString("ko-KR"); };

/** 분개 입력·수정 창 */
export function JournalButton({ entry, clients, clientId, label = "분개 입력", className = "btn btn-primary" }: {
  entry?: EntryView; clients?: { id: number; name: string; code: string | null }[]; clientId?: number; label?: string; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return <>
    <button type="button" className={className} onClick={() => setOpen(true)}>{label}</button>
    {open && <Modal title={entry ? "분개 수정" : "분개 입력"} onClose={() => setOpen(false)} width="w-[min(1100px,96vw)]">
      <JournalForm entry={entry} clients={clients} clientId={clientId} onDone={() => { setOpen(false); router.refresh(); }} />
    </Modal>}
  </>;
}

function JournalForm({ entry, clients, clientId, onDone }: { entry?: EntryView; clients?: { id: number; name: string; code: string | null }[]; clientId?: number; onDone: () => void }) {
  const [lines, setLines] = useState<Line[]>(() => entry
    ? entry.lines.map((l) => ({ account: l.account, debit: l.debit ? won(l.debit) : "", credit: l.credit ? won(l.credit) : "", partner: l.partner ?? "", desc: l.desc ?? "" }))
    : [blank(), blank()]);
  const set = (i: number, k: keyof Line, v: string) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const sum = (k: "debit" | "credit") => lines.reduce((a, l) => a + (parseAmount(l[k]) ?? 0), 0);
  const dr = sum("debit"), cr = sum("credit"), gap = dr - cr;
  /** 차액을 이 줄에 채워 넣기 */
  const fill = (i: number) => setLines((ls) => ls.map((l, j) => {
    if (j !== i) return l;
    const own = (parseAmount(l.debit) ?? 0) - (parseAmount(l.credit) ?? 0), rest = gap - own; // 이 줄을 뺀 나머지 차액
    return rest > 0 ? { ...l, debit: "", credit: won(rest) } : rest < 0 ? { ...l, debit: won(-rest), credit: "" } : l;
  }));
  return (
    <ActionForm action={saveEntry.bind(null, entry?.id ?? null)} onDone={onDone} className="space-y-3" submit="분개 저장">
      <div className="grid gap-3 sm:grid-cols-4">
        {entry ? <p className="text-sm sm:col-span-2"><span className="lbl">거래처</span>{clients?.find((c) => c.id === entry.clientId)?.name ?? "현재 거래처"}</p>
          : clients && !clientId ? <Select label="거래처" name="clientId" required empty="거래처 선택" options={toOpts(clients)} wide={false} />
            : <input type="hidden" name="clientId" value={clientId} />}
        <Input label="전표 일자" name="date" type="date" required defaultValue={entry?.date ?? today()} />
        <div className="sm:col-span-2"><Input label="전표 메모 (선택)" name="memo" maxLength={300} defaultValue={entry?.memo ?? ""} placeholder="예: 주식 매도대금 입금" /></div>
      </div>
      <datalist id="acct-list">{GROUPS.flatMap((g) => ACCOUNTS[g].map((a) => <option key={a} value={a}>{g}</option>))}</datalist>
      <div className="overflow-x-auto">
        <table className="tbl min-w-[880px]">
          <thead><tr><th className="w-8">#</th><th className="w-48">계정과목</th><th className="w-36 text-right">차변</th><th className="w-36 text-right">대변</th><th className="w-36">거래처</th><th>적요</th><th className="w-24"></th></tr></thead>
          <tbody>{lines.map((l, i) => {
            const g = l.account ? groupOf(l.account) : null;
            return (
              <tr key={i}>
                <td className="text-slate-400">{i + 1}</td>
                <td><input name="account" list="acct-list" className={`input ${l.account && !g ? "border-red-400" : ""}`} value={l.account} onChange={(e) => set(i, "account", e.target.value)} aria-label={`${i + 1}번째 줄 계정과목`} placeholder="예: 보통예금" autoComplete="off" />
                  <span className={`block text-[11px] ${g ? "text-slate-400" : "text-red-600"}`}>{l.account ? g ?? "목록에 없는 계정" : " "}</span></td>
                <td><input name="debit" inputMode="numeric" className="input text-right" value={l.debit} onChange={(e) => set(i, "debit", e.target.value)} onBlur={(e) => set(i, "debit", fmt(e.target.value))} aria-label={`${i + 1}번째 줄 차변`} /></td>
                <td><input name="credit" inputMode="numeric" className="input text-right" value={l.credit} onChange={(e) => set(i, "credit", e.target.value)} onBlur={(e) => set(i, "credit", fmt(e.target.value))} aria-label={`${i + 1}번째 줄 대변`} /></td>
                <td><input name="partner" className="input" maxLength={100} value={l.partner} onChange={(e) => set(i, "partner", e.target.value)} aria-label={`${i + 1}번째 줄 거래처`} /></td>
                <td><input name="desc" className="input" maxLength={300} value={l.desc} onChange={(e) => set(i, "desc", e.target.value)} aria-label={`${i + 1}번째 줄 적요`} /></td>
                <td className="whitespace-nowrap">
                  {gap !== 0 && <button type="button" className="btn btn-sm" title="차액을 이 줄에 채우기" onClick={() => fill(i)}>차액</button>}
                  {lines.length > 2 && <button type="button" className="btn btn-sm ml-1" aria-label={`${i + 1}번째 줄 삭제`} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>×</button>}
                </td>
              </tr>
            );
          })}</tbody>
          <tfoot><tr className="font-semibold">
            <td colSpan={2}><button type="button" className="btn btn-sm" onClick={() => setLines((ls) => [...ls, blank()])}>+ 줄 추가</button></td>
            <td className="text-right tabular-nums">{won(dr)}</td><td className="text-right tabular-nums">{won(cr)}</td>
            <td colSpan={3} className={gap ? "text-red-600" : "text-green-700"}>{gap ? `차액 ${won(Math.abs(gap))}원 (${gap > 0 ? "대변" : "차변"} 부족)` : dr ? "차대 일치" : ""}</td>
          </tr></tfoot>
        </table>
      </div>
      <p className="text-xs text-slate-500">계정과목은 입력하면 목록이 나옵니다. 한 줄에는 차변·대변 중 한쪽에만 금액을 넣고, 차변 합계와 대변 합계가 같아야 저장됩니다.</p>
    </ActionForm>
  );
}

/** 재무제표 직접 입력·수정 창 */
export function StatementButton({ clientId, year, data, note, label, className = "btn btn-primary" }: {
  clientId: number; year?: number; data?: Partial<FsData>; note?: string | null; label: string; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [vals, setVals] = useState<Partial<FsData>>(data ?? {});
  const router = useRouter();
  const f = computeFs(vals), warn = fsWarnings(f);
  return <>
    <button type="button" className={className} onClick={() => { setVals(data ?? {}); setOpen(true); }}>{label}</button>
    {open && <Modal title={year ? `${year}년 재무제표 수정` : "재무제표 입력"} onClose={() => setOpen(false)} width="w-[min(860px,96vw)]">
      <ActionForm action={saveStatement.bind(null, clientId)} onDone={() => { setOpen(false); router.refresh(); }} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-4">
          {year ? <input type="hidden" name="year" value={year} /> : <Input label="사업연도" name="year" type="number" min={2000} max={2100} required defaultValue={new Date().getFullYear() - 1} />}
          <div className="sm:col-span-3"><Input label="메모 (선택)" name="note" maxLength={500} defaultValue={note ?? ""} placeholder="예: 세무사랑 표준재무제표 기준" /></div>
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          {(["BS", "PL"] as const).map((part) => (
            <fieldset key={part} className="space-y-2">
              <legend className="h2 mb-1">{part === "BS" ? "재무상태표" : "손익계산서"}</legend>
              {FS_INPUTS.filter(([, , p]) => p === part).map(([k, l]) => (
                <label key={k} className="flex items-center gap-2 text-sm">
                  <span className={`w-36 shrink-0 ${l.startsWith(" ") ? "pl-3 text-slate-500" : ""}`}>{l.trim()}</span>
                  <input name={k} inputMode="numeric" className="input text-right" defaultValue={data?.[k] ? won(data[k]) : ""}
                    onChange={(e) => setVals((v) => ({ ...v, [k]: parseAmount(e.target.value) ?? 0 }))}
                    onBlur={(e) => { const n = parseAmount(e.target.value); if (n) e.target.value = won(n); }} />
                </label>
              ))}
              <dl className="mt-2 space-y-0.5 rounded bg-slate-50 p-2 text-sm">
                {(part === "BS" ? [["자산총계", f.totalAssets], ["부채총계", f.totalLiab], ["자본총계", f.equity]] as const
                  : [["매출총이익", f.grossProfit], ["영업이익", f.opIncome], ["당기순이익", f.netIncome]] as const).map(([l, v]) => (
                  <div key={l} className="flex justify-between"><dt className="text-slate-500">{l} (자동 계산)</dt><dd className={`tabular-nums font-semibold ${v < 0 ? "text-red-600" : ""}`}>{won(v)}</dd></div>
                ))}
              </dl>
            </fieldset>
          ))}
        </div>
        {warn.length > 0 && <ul className="text-sm text-amber-700">{warn.map((w) => <li key={w}>⚠ {w}</li>)}</ul>}
        <p className="text-xs text-slate-500">원 단위로 입력합니다. 손실·감소는 −1,000 또는 (1,000)으로 적습니다. 합계 항목은 자동 계산되며, ‘└’ 항목은 위 항목에 포함된 내역입니다.</p>
      </ActionForm>
    </Modal>}
  </>;
}

/** 분개장 전표로 재무제표 만들기 */
export function FromJournalButton({ clientId, years }: { clientId: number; years: number[] }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return <>
    <button type="button" className="btn" onClick={() => setOpen(true)} disabled={!years.length} title={years.length ? "" : "분개가 없습니다"}>분개장에서 불러오기</button>
    {open && <Modal title="분개장으로 재무제표 만들기" onClose={() => setOpen(false)}>
      <ActionForm action={statementFromJournal.bind(null, clientId)} submit="만들기" onDone={() => { setOpen(false); router.refresh(); }} className="space-y-3">
        <label className="block"><span className="lbl">사업연도</span><select name="year" className="input" defaultValue={years[0]}><Options options={years.map((y) => ({ value: y, label: `${y}년` }))} /></select></label>
        <p className="text-sm text-slate-600">재무상태표는 그해 12월 31일까지의 모든 분개를 누적하고, 손익계산서는 그해 분개만 집계합니다. 같은 연도 재무제표가 있으면 덮어씁니다(변경 이력에 남음).</p>
        <p className="text-xs text-amber-700">전기이월 잔액을 분개로 입력해 두지 않았다면 재무상태표 금액이 실제와 다를 수 있습니다.</p>
      </ActionForm>
    </Modal>}
  </>;
}

export type ParsedYear = { year: number; data: FsData; found: FsKey[]; checks: { label: string; file: number; calc: number }[] };
export type ParseResult = { years: ParsedYear[]; warnings: string[]; existing: number[]; fileName: string };

const bad = (y: ParsedYear) => y.checks.filter((c) => c.file !== c.calc);

/** 읽어 온 재무제표 미리보기: 연도별 선택, 기존 자료 덮어씀 표시, 파일 합계와 자동 계산 대조 */
export function FsPreview({ res, pick, setPick }: { res: ParseResult; pick: Set<number>; setPick: (s: Set<number>) => void }) {
  return <>
    {res.years.length > 0 && <div className="overflow-x-auto"><table className="tbl">
      <thead><tr><th>항목</th>{res.years.map((y) => <th key={y.year} className="text-right">
        <label className="inline-flex items-center gap-1"><input type="checkbox" checked={pick.has(y.year)} onChange={(e) => { const n = new Set(pick); if (e.target.checked) n.add(y.year); else n.delete(y.year); setPick(n); }} />{y.year}년</label>
        {res.existing.includes(y.year) && <p className="text-[11px] font-normal text-amber-700">기존 자료 덮어씀</p>}
        <p className={`text-[11px] font-normal ${bad(y).length ? "text-red-600" : "text-green-700"}`}>{y.checks.length ? (bad(y).length ? `검산 불일치 ${bad(y).length}건` : `검산 ${y.checks.length}건 일치`) : "검산할 합계 없음"}</p>
      </th>)}</tr></thead>
      <tbody>{FS_ROWS.map((r) => <tr key={r.key} className={r.sum ? "bg-slate-50 font-semibold" : ""}>
        <td className={r.label.startsWith(" ") ? "pl-6 text-slate-500" : ""}>{r.label.trim()}</td>
        {res.years.map((y) => {
          const f = computeFs(y.data), v = f[r.key], chk = y.checks.find((c) => c.label === r.label.trim());
          const miss = !r.sum && !y.found.includes(r.key as FsKey);
          return <td key={y.year} className={`text-right tabular-nums ${v < 0 ? "text-red-600" : ""} ${miss ? "text-slate-300" : ""}`} title={miss ? "파일에 없어 0으로 처리" : ""}>
            {won(v)}{chk && chk.file !== chk.calc && <p className="text-[11px] font-normal text-red-600">파일: {won(chk.file)}</p>}{chk && chk.file === chk.calc && <span className="ml-1 text-[11px] text-green-700">✓</span>}
          </td>;
        })}
      </tr>)}</tbody>
    </table></div>}
    <p className="text-xs text-slate-500">회색 숫자는 파일에서 찾지 못해 0으로 둔 항목입니다. ✓는 파일의 합계와 자동 계산이 일치한 항목입니다.</p>
  </>;
}

/** 재무제표 엑셀 불러오기: 파일 읽기 → 미리보기·검산 → 고른 연도만 저장 */
export function StatementImport({ clientId }: { clientId: number }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const [res, setRes] = useState<ParseResult | null>(null), [pick, setPick] = useState<Set<number>>(new Set());
  const [saving, start] = useTransition();
  const router = useRouter();
  const close = () => { setOpen(false); setRes(null); setErr(""); };
  async function read(form: HTMLFormElement) {
    setBusy(true); setErr("");
    try {
      const r = await fetch(`/api/clients/${clientId}/statements`, { method: "POST", body: new FormData(form) });
      const d = await readJson<ParseResult>(r);
      if (!r.ok) { setErr(d.message ?? "읽지 못했습니다."); return; }
      setRes(d); setPick(new Set(d.years.map((y) => y.year)));
    } catch { setErr("읽지 못했습니다. 연결을 확인해 주세요."); } finally { setBusy(false); }
  }
  const save = () => start(async () => {
    if (!res) return;
    const items = res.years.filter((y) => pick.has(y.year)).map((y) => ({ year: y.year, data: y.data }));
    const r = await importStatements(clientId, items, res.fileName);
    if (!r.ok) { setErr(r.message ?? "저장하지 못했습니다."); return; }
    close(); router.refresh();
  });
  return <>
    <button type="button" className="btn" onClick={() => setOpen(true)}>엑셀 불러오기</button>
    {open && <Modal title="재무제표 엑셀 불러오기" onClose={close} width="w-[min(980px,96vw)]">
      {!res ? <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); read(e.currentTarget); }}>
        <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
          <label className="block"><span className="lbl">엑셀 파일 (.xlsx)</span><input type="file" name="file" accept=".xlsx" required className="input" /></label>
          <label className="block"><span className="lbl">당기 연도 (자동 인식 실패 시)</span><input type="number" name="year" min={2000} max={2100} className="input" placeholder="예: 2025" /></label>
        </div>
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-slate-600">
          <li><b>세무사랑Pro</b>: 결산/재무제표 → 재무상태표·손익계산서 화면에서 <b>엑셀 저장</b>한 파일. 당기·전기 2개 연도를 함께 읽습니다. (시산표·잉여금처분계산서 시트는 건너뜀)</li>
          <li><b>직접 작성</b>: <a className="link" href="/api/statements/template">불러오기 양식 내려받기</a> 후 금액을 채워 올리세요.</li>
          <li>읽은 값은 저장 전에 미리보기로 확인하며, 파일의 합계(자산총계·당기순이익 등)와 자동 계산값을 대조합니다.</li>
        </ul>
        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
        <div className="flex justify-end"><button className="btn btn-primary" disabled={busy}>{busy ? "읽는 중…" : "파일 읽기"}</button></div>
      </form> : <div className="space-y-3">
        <p className="text-sm text-slate-600">{res.fileName} · 연도 {res.years.length}개 인식</p>
        {res.warnings.map((w) => <p key={w} className="text-sm text-amber-700">⚠ {w}</p>)}
        <FsPreview res={res} pick={pick} setPick={setPick} />
        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
        <div className="flex justify-between">
          <button type="button" className="btn" onClick={() => { setRes(null); setErr(""); }}>다른 파일 선택</button>
          <button type="button" className="btn btn-primary" disabled={saving || !pick.size} onClick={save}>{saving ? "저장 중…" : `선택한 ${pick.size}개 연도 저장`}</button>
        </div>
      </div>}
    </Modal>}
  </>;
}

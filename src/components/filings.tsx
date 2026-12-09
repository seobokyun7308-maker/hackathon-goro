"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { deleteFiling, saveFiling, setFilingAssignee, setFilingStatus } from "@/app/actions/filings";
import { CLOSED, dday, fmtBiz, KINDS, PERIODS, STATUSES, suggestDue, TAX, TAX_TYPES, type Result, type TaxType } from "@/lib/const";
import type { FilingRow } from "@/lib/queries";
import { ActionButton, ActionForm, Modal } from "./forms";
import { Badge, Input, Options, Select, Text, toOpts } from "./ui";

type P = { id: number; name: string; code?: string | null }[];

function FilingForm({ f, staff, clients, clientId, taxType, onDone }: { f?: FilingRow; staff: P; clients?: P; clientId?: number; taxType?: TaxType; onDone: () => void }) {
  const [type, setType] = useState<TaxType>(taxType ?? "VAT");
  const [year, setYear] = useState(new Date().getFullYear()), [period, setPeriod] = useState(PERIODS[type][0]), [kind, setKind] = useState(KINDS[type][0]);
  const due = f ? (f.dueDate ?? "") : suggestDue(type, year, period, kind);
  return (
    <ActionForm action={saveFiling.bind(null, f?.id ?? null)} onDone={onDone}>
      {f ? <p className="col-span-full rounded bg-navy-50 px-3 py-2 font-medium">{f.client} · {TAX[f.taxType]} {f.year}년 {f.period} · {f.kind}</p> : <>
        {clientId ? <input type="hidden" name="clientId" value={clientId} /> : <Select wide label="거래처" name="clientId" required empty="선택" options={toOpts(clients ?? [])} />}
        <Select label="신고 종류" name="taxType" value={type} onChange={(e) => { const t = e.target.value as TaxType; setType(t); setPeriod(PERIODS[t][0]); setKind(KINDS[t][0]); }} options={TAX_TYPES.map((t) => ({ value: t, label: TAX[t] }))} />
        <Input label="귀속연도" name="year" type="number" min={2000} max={2100} value={year} onChange={(e) => setYear(Number(e.target.value))} />
        <Select label="과세기간" name="period" value={period} onChange={(e) => setPeriod(e.target.value)} options={PERIODS[type]} />
        <Select label={type === "STATEMENT" ? "지급명세서 종류" : "신고구분"} name="kind" value={kind} onChange={(e) => setKind(e.target.value)} options={KINDS[type]} />
      </>}
      <Input key={due} label="신고예정일 (법정기한)" name="dueDate" type="date" defaultValue={due} />
      <Input label="내부 마감일" name="internalDue" type="date" defaultValue={f?.internalDue ?? ""} />
      <Input label="신고일 / 제출일" name="filedDate" type="date" defaultValue={f?.filedDate ?? ""} />
      <Select label="상태" name="status" defaultValue={f?.status ?? "예정"} options={STATUSES} />
      <Select label="담당자" name="assigneeId" defaultValue={f?.assigneeId ?? ""} empty="미지정" options={toOpts(staff)} />
      <Text label="비고" name="note" rows={2} defaultValue={f?.note ?? ""} />
    </ActionForm>
  );
}

export function NewFiling({ staff, clients, clientId, taxType }: { staff: P; clients?: P; clientId?: number; taxType?: TaxType }) {
  const [open, setOpen] = useState(false);
  return <>
    <button className="btn btn-primary" onClick={() => setOpen(true)}>신고 등록</button>
    {open && <Modal title="신고 등록" onClose={() => setOpen(false)}><FilingForm staff={staff} clients={clients} clientId={clientId} taxType={taxType} onDone={() => setOpen(false)} /></Modal>}
  </>;
}

export function FilingTable({ rows, staff, editable, hideClient }: { rows: FilingRow[]; staff: P; editable: boolean; hideClient?: boolean }) {
  const [edit, setEdit] = useState<FilingRow | null>(null), [checked, setChecked] = useState<number[]>([]), [max, setMax] = useState(100);
  const [busy, start] = useTransition();
  const ids = checked.filter((id) => rows.some((r) => r.id === id));
  const view = rows.slice(0, max);
  const exec = (fn: () => Promise<Result>) => start(async () => { const r = await fn(); if (r.message) alert(r.message); });
  if (!rows.length) return <p className="empty">해당하는 신고가 없습니다.</p>;
  return (
    <div className={busy ? "opacity-60" : ""}>
      {editable && ids.length > 0 && <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-navy-50 px-4 py-2 text-sm">
        <b>{ids.length}건 선택</b>
        <select className="input input-auto" aria-label="선택 항목 상태 변경" value="" onChange={(e) => { const v = e.target.value; exec(() => setFilingStatus(ids, v)); setChecked([]); }}><Options empty="상태 일괄 변경" options={STATUSES} /></select>
        <select className="input input-auto" aria-label="선택 항목 담당자 변경" value="" onChange={(e) => { const v = e.target.value; exec(() => setFilingAssignee(ids, Number(v) || null)); setChecked([]); }}><Options empty="담당자 일괄 변경" options={[...toOpts(staff), { value: "0", label: "미지정" }]} /></select>
      </div>}
      <div className="overflow-x-auto"><table className="tbl">
        <thead><tr>
          {editable && <th><input type="checkbox" aria-label="전체 선택" checked={ids.length > 0 && view.every((r) => ids.includes(r.id))} onChange={(e) => setChecked(e.target.checked ? view.map((r) => r.id) : [])} /></th>}
          {!hideClient && <><th>거래처</th><th>사업자번호</th></>}
          {["신고종류", "귀속", "구분", "신고예정일", "내부마감", "남은 기간", "신고일", "담당자", "진행상태", "비고", ""].map((h, i) => <th key={i}>{h}</th>)}
        </tr></thead>
        <tbody>{view.map((f) => {
          const open = !CLOSED.includes(f.status);
          return (
            <tr key={f.id}>
              {editable && <td><input type="checkbox" aria-label={`${f.client} 선택`} checked={ids.includes(f.id)} onChange={(e) => setChecked(e.target.checked ? [...ids, f.id] : ids.filter((x) => x !== f.id))} /></td>}
              {!hideClient && <><td><Link prefetch={false} className="link" href={`/clients/${f.clientId}`}>{f.client}</Link></td><td className="tabular-nums">{fmtBiz(f.bizNo)}</td></>}
              <td>{TAX[f.taxType]}</td><td>{f.year} {f.period}</td><td>{f.kind}</td>
              <td className="tabular-nums">{f.dueDate ?? "-"}</td><td className="tabular-nums">{f.internalDue ?? "-"}</td>
              <td className={f.late ? "font-semibold text-red-600" : ""}>{open ? dday(f.dueDate) : ""}</td>
              <td className="tabular-nums">{f.filedDate ?? "-"}</td><td>{f.assignee ?? <span className="text-slate-300">미지정</span>}</td>
              <td><span className="flex items-center gap-1">
                <Badge>{f.status}</Badge>{f.late && f.status !== "지연" && <Badge>지연</Badge>}
                {editable && <select className="rounded border border-slate-200 text-xs" aria-label={`${f.client} 상태 변경`} value={f.status} disabled={busy} onChange={(e) => { const v = e.target.value; exec(() => setFilingStatus([f.id], v)); }}><Options options={STATUSES} /></select>}
              </span></td>
              <td className="max-w-40 truncate" title={f.note ?? ""}>{f.note}</td>
              <td>{editable && <span className="flex gap-1"><button className="btn btn-sm" onClick={() => setEdit(f)}>수정</button><ActionButton className="btn btn-sm btn-danger" confirm="이 신고를 삭제할까요?" action={() => deleteFiling(f.id)}>삭제</ActionButton></span>}</td>
            </tr>);
        })}</tbody>
      </table></div>
      {rows.length > max && <div className="p-3 text-center"><button className="btn" onClick={() => setMax(max + 200)}>더 보기 ({rows.length - max}건)</button></div>}
      {edit && <Modal title="신고 수정" onClose={() => setEdit(null)}><FilingForm f={edit} staff={staff} onDone={() => setEdit(null)} /></Modal>}
    </div>
  );
}

/** 일정 자동 등록의 종류 선택 + 거래처 체크 목록 */
export function ClientPicker({ rows }: { rows: { id: number; name: string; code: string | null; info: string; on: boolean; done: boolean; hint: string }[] }) {
  const [sel, setSel] = useState(new Set(rows.filter((r) => r.on).map((r) => r.id)));
  const free = rows.filter((r) => !r.done);
  return (
    <div className="col-span-full"><p className="lbl">대상 거래처: {sel.size}곳 선택</p>
      <span className="mb-2 flex gap-2">
        <button type="button" className="btn btn-sm" onClick={() => setSel(new Set(free.map((r) => r.id)))}>전체 선택</button>
        <button type="button" className="btn btn-sm" onClick={() => setSel(new Set())}>전체 해제</button>
        <button type="button" className="btn btn-sm" onClick={() => setSel(new Set(rows.filter((r) => r.on).map((r) => r.id)))}>추천 대상</button>
      </span>
      <span className="grid max-h-[26rem] gap-x-4 overflow-y-auto rounded border border-slate-200 p-3 md:grid-cols-2">
        {rows.map((r) => (
          <label key={r.id} className={`flex items-center gap-2 py-1 text-sm ${r.done ? "text-slate-400" : ""}`}>
            <input type="checkbox" name="clientIds" value={r.id} disabled={r.done} checked={!r.done && sel.has(r.id)} onChange={(e) => { const s = new Set(sel); if (e.target.checked) s.add(r.id); else s.delete(r.id); setSel(s); }} />
            <span className="w-12 text-xs text-slate-400">{r.code}</span><span>{r.name}</span><span className="text-xs text-slate-400">{r.done ? "등록됨" : r.info}</span>
            {r.hint && <span className="text-xs text-amber-700">{r.hint}</span>}
          </label>))}
      </span>
    </div>
  );
}

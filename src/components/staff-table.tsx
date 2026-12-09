"use client";
import { useState, useTransition } from "react";
import { assignStaff } from "@/app/actions/clients";
import { textMatch } from "@/lib/const";
import { Options, toOpts } from "./ui";

export function StaffTable({ rows, staff, editable }: { rows: { id: number; name: string; code: string | null; entity: string | null; staffId: number | null; staff: string | null }[]; staff: { id: number; name: string }[]; editable: boolean }) {
  const [q, setQ] = useState(""), [who, setWho] = useState(""), [sel, setSel] = useState<number[]>([]), [to, setTo] = useState(""), [also, setAlso] = useState(true), [busy, start] = useTransition();
  const view = rows.filter((r) => (textMatch(r.name, q) || textMatch(r.code, q)) && (!who || (who === "none" ? !r.staffId : r.staffId === Number(who))));
  const ids = sel.filter((id) => view.some((r) => r.id === id));
  return <>
    <div className="flex flex-wrap items-center gap-2 p-3">
      <input type="search" className="input input-auto" placeholder="거래처 검색" value={q} onChange={(e) => setQ(e.target.value)} />
      <select className="input input-auto" aria-label="현재 담당" value={who} onChange={(e) => setWho(e.target.value)}><Options empty="담당 전체" options={[...toOpts(staff), { value: "none", label: "미지정" }]} /></select>
      {editable && <span className="ml-auto flex flex-wrap items-center gap-2 text-sm"><b>{ids.length}곳 선택</b>
        <select className="input input-auto" aria-label="새 담당자" value={to} onChange={(e) => setTo(e.target.value)}><Options empty="새 담당자" options={[...toOpts(staff), { value: "0", label: "미지정으로" }]} /></select>
        <label className="flex items-center gap-1"><input type="checkbox" checked={also} onChange={(e) => setAlso(e.target.checked)} />미완료 신고 담당도 변경</label>
        <button className="btn btn-primary" disabled={busy || !ids.length || !to} onClick={() => start(async () => { const r = await assignStaff(ids, Number(to) || null, also); if (r.message) alert(r.message); if (r.ok) setSel([]); })}>변경</button></span>}
    </div>
    <table className="tbl"><thead><tr><th>{editable && <input type="checkbox" aria-label="전체 선택" checked={ids.length > 0 && ids.length === view.length} onChange={(e) => setSel(e.target.checked ? view.map((r) => r.id) : [])} />}</th><th>코드</th><th>거래처</th><th>구분</th><th>담당 직원</th></tr></thead>
      <tbody>{view.map((r) => <tr key={r.id}><td>{editable && <input type="checkbox" aria-label={`${r.name} 선택`} checked={ids.includes(r.id)} onChange={(e) => setSel(e.target.checked ? [...ids, r.id] : ids.filter((x) => x !== r.id))} />}</td><td>{r.code}</td><td>{r.name}</td><td>{r.entity}</td><td>{r.staff ?? <span className="text-slate-300">미지정</span>}</td></tr>)}</tbody></table>
  </>;
}

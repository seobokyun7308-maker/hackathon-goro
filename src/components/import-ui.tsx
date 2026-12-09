"use client";
import { readJson } from "@/lib/http";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { applyNow, previewImport } from "@/app/actions/imports";
import { TAX, TAX_TYPES } from "@/lib/const";
import { fieldLabel, FIELDS, type Mapping, type Target } from "@/lib/fields";
import type { Diff, Kind } from "@/lib/importer";
import { ActionForm } from "./forms";
import { Input, Select } from "./ui";

export function Uploader() {
  const [busy, setBusy] = useState(false), [res, setRes] = useState<{ name: string; id?: number; error?: string }[]>([]), [err, setErr] = useState("");
  const router = useRouter();
  return (
    <form onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setErr("");
      try {
        const r = await fetch("/api/import", { method: "POST", body: new FormData(e.currentTarget) });
        const d = await readJson<{ results?: typeof res }>(r);
        if (!r.ok) { setErr(d.message ?? "업로드하지 못했습니다."); return; }
        const list = d.results ?? [];
        setRes(list);
        if (list.length === 1 && list[0].id) router.push(`/import/${list[0].id}`); else router.refresh();
      } catch { setErr("업로드하지 못했습니다. 연결을 확인해 주세요."); } finally { setBusy(false); }
    }}>
      <div className="flex flex-wrap gap-2"><input type="file" name="files" accept=".xlsx" multiple required className="input w-auto flex-1" aria-label="엑셀 파일" /><button className="btn btn-primary" disabled={busy}>{busy ? "읽는 중…" : "업로드"}</button></div>
      <p className="mt-2 text-xs text-slate-500">여러 파일을 한 번에 올릴 수 있습니다. 업로드만으로는 반영되지 않고, 미리보기에서 확인한 뒤 반영됩니다.</p>
      {err && <p role="alert" className="mt-2 text-sm text-red-600">{err}</p>}
      <ul className="mt-2 text-sm">{res.map((r, i) => <li key={i} className={r.error ? "text-red-600" : "text-green-700"}>{r.name}: {r.error ?? <Link className="link" href={`/import/${r.id}`}>미리보기 열기</Link>}</li>)}</ul>
    </form>
  );
}

type TableInfo = { sheet: string; layout: string; headerRow: number; headers: string[]; count: number; target: Target; maps: Record<Target, Mapping> };
export function MappingForm({ id, tables, config }: { id: number; tables: TableInfo[]; config: { sheet?: string; headerRow?: number; taxType?: string; mapping?: Mapping; target?: Target } }) {
  const router = useRouter();
  const [sheet, setSheet] = useState(config.sheet && tables.some((t) => t.sheet === config.sheet) ? config.sheet : tables[0].sheet);
  const t = tables.find((x) => x.sheet === sheet)!;
  const [target, setTarget] = useState<Target>(config.target ?? t.target);
  const map = config.mapping && config.sheet === sheet && config.target === target ? config.mapping : t.maps[target];
  const cols = t.headers.map((h, i) => ({ value: i, label: h || `(${i + 1}번째 열)` })).filter((c) => t.headers[c.value]);
  return (
    <ActionForm action={previewImport.bind(null, id)} submit="미리보기 만들기" onDone={() => router.refresh()} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <Select label="시트" name="sheet" value={sheet} onChange={(e) => { setSheet(e.target.value); setTarget(tables.find((x) => x.sheet === e.target.value)!.target); }} options={tables.map((x) => ({ value: x.sheet, label: `${x.sheet} (${x.count}건)` }))} />
        <Select label="데이터 종류" name="target" value={target} onChange={(e) => setTarget(e.target.value as Target)} options={[{ value: "CLIENT", label: "거래처 정보" }, { value: "FILING", label: "신고 이력" }]} />
        {t.layout === "일반 표" && <div><Input label="머리글 행 번호" type="number" min={1} max={100} name="headerRow" defaultValue={t.headerRow} onBlur={(e) => { const v = e.target.value; if (v && Number(v) !== t.headerRow) router.push(`/import/${id}?h=${Number(v)}`); }} /></div>}
        {target === "FILING" && <Select label="신고종류 열이 없을 때" name="taxType" defaultValue={config.taxType ?? ""} empty="지정 안 함" options={TAX_TYPES.map((x) => ({ value: x, label: TAX[x] }))} />}
      </div>
      <p className="text-sm text-slate-600">인식한 양식: <b>{t.layout}</b>. 자동으로 연결된 열을 확인하고 필요하면 바꾸세요.</p>
      <div key={sheet + target} className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {Object.entries(FIELDS[target]).map(([f, [label]]) => <Select key={f} label={label} name={"map_" + f} defaultValue={map[f] ?? ""} empty="(사용 안 함)" options={cols} />)}
      </div>
    </ActionForm>
  );
}

const KINDS: [Kind, string, string][] = [["NEW", "신규 등록", "text-blue-700"], ["UPDATE", "정보 수정", "text-orange-700"], ["SAME", "변경 없음", "text-slate-500"], ["DUPLICATE", "중복", "text-amber-700"], ["REVIEW", "확인 필요", "text-purple-700"], ["ERROR", "오류", "text-red-600"]];
type D = { id: number; rowNo: number; kind: string; label: string; message: string | null; diff: Diff[]; applied: boolean };

export function PreviewTable({ id, details, target, live }: { id: number; details: D[]; target: string; live: boolean }) {
  const usable = (d: D) => d.kind === "NEW" || d.kind === "UPDATE" || (target === "CLIENT" && (d.kind === "DUPLICATE" || d.kind === "REVIEW"));
  const [sel, setSel] = useState(new Set(details.filter((d) => d.kind === "NEW" || d.kind === "UPDATE").map((d) => d.id)));
  const n = (k: Kind) => details.filter((d) => d.kind === k).length;
  const [only, setOnly] = useState<string>(""), [busy, start] = useTransition();
  const router = useRouter(), view = details.filter((d) => !only || d.kind === only);
  return <>
    <div className="flex flex-wrap items-center gap-2 px-4 py-3">
      <button className={`btn ${only ? "" : "btn-primary"}`} onClick={() => setOnly("")}>전체 {details.length}</button>
      {KINDS.filter(([k]) => n(k)).map(([k, l]) => <button key={k} className={`btn ${only === k ? "btn-primary" : ""}`} onClick={() => setOnly(k)}>{l} {n(k)}</button>)}
      {live && <button className="btn btn-primary ml-auto" disabled={busy || !sel.size} onClick={() => { if (confirm(`선택한 ${sel.size}건을 반영할까요?`)) start(async () => { const r = await applyNow(id, [...sel]); alert(r.message ?? "완료"); router.refresh(); }); }}>{busy ? "반영 중…" : `선택한 ${sel.size}건 반영`}</button>}
    </div>
    <div className="max-h-[70vh] overflow-auto"><table className="tbl"><thead><tr><th>{live && <input type="checkbox" aria-label="보이는 항목 선택" onChange={(e) => { const s = new Set(sel); view.filter(usable).forEach((d) => (e.target.checked ? s.add(d.id) : s.delete(d.id))); setSel(s); }} />}</th><th>행</th><th>구분</th><th>대상</th><th>변경 내용 / 안내</th></tr></thead>
      <tbody>{view.map((d) => { const k = KINDS.find(([x]) => x === d.kind); return <tr key={d.id}>
        <td>{live ? usable(d) && <input type="checkbox" aria-label={`${d.label} 선택`} checked={sel.has(d.id)} onChange={(e) => { const s = new Set(sel); if (e.target.checked) s.add(d.id); else s.delete(d.id); setSel(s); }} /> : d.applied && "✓"}</td>
        <td>{d.rowNo}</td><td className={`font-medium ${k?.[2]}`}>{k?.[1]}</td><td>{d.label}</td>
        <td className="!whitespace-normal text-xs">{d.diff.map((x) => <p key={x.field}><b>{fieldLabel(x.field)}</b> <span className="text-slate-400 line-through">{x.from ?? "(없음)"}</span> → <span className="text-orange-700">{x.to}</span></p>)}{d.message}</td></tr>; })}</tbody></table></div>
  </>;
}

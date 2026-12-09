"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toggleFavorite } from "@/app/actions/clients";
import { CLIENT_STATUSES, digits, fmtBiz, STATUSES, TAX, TAX_TYPES, textMatch } from "@/lib/const";
import type { ClientRow } from "@/lib/queries";
import { ActionButton } from "./forms";
import { Badge, Options, Status } from "./ui";

const BY = [
  { value: "all", label: "통합검색" }, { value: "name", label: "상호명" }, { value: "bizNo", label: "사업자번호" }, { value: "ceo", label: "대표자명" },
  { value: "phone", label: "전화번호" }, { value: "staff", label: "담당자" }, { value: "code", label: "거래처 코드" },
];
function hit(c: ClientRow, by: string, q: string) {
  const d = digits(q), numeric = !!d && /^[\d\s\-.)(]+$/.test(q);
  const t: Record<string, () => boolean> = {
    name: () => textMatch(c.name, q), ceo: () => textMatch(c.ceo, q), code: () => textMatch(c.code, q),
    bizNo: () => numeric && !!c.bizNo?.includes(d),
    phone: () => numeric && [c.phone, c.mobile].some((p) => digits(p).includes(d)) || (numeric && c.contacts.includes(d)),
    staff: () => textMatch(c.staff, q) || textMatch(c.contactName, q) || textMatch(c.contacts, q),
  };
  return by === "all" ? Object.values(t).some((f) => f()) : t[by]();
}

export function Fav({ id, on }: { id: number; on: boolean }) {
  return <ActionButton action={() => toggleFavorite(id)} title={on ? "즐겨찾기 해제" : "즐겨찾기 추가"} className={`text-base leading-none ${on ? "text-amber-500" : "text-slate-300 hover:text-amber-400"}`}>★</ActionButton>;
}

function Chips({ title, rows }: { title: string; rows: ClientRow[] }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="w-24 text-slate-500">{title}</span>
      {rows.length ? rows.map((c) => <Link key={c.id} prefetch={false} href={`/clients/${c.id}`} className="rounded-full border border-slate-200 bg-white px-2.5 py-1 hover:border-navy-600">{c.name}</Link>) : <span className="text-slate-400">아직 없습니다</span>}
    </div>
  );
}

/** 선택한 거래처의 핵심정보 */
function Preview({ c }: { c: ClientRow }) {
  const info: [string, React.ReactNode][] = [["사업자번호", fmtBiz(c.bizNo)], ["대표자", c.ceo], ["구분", [c.entity, c.taxKind].filter(Boolean).join(" · ")], ["전화", c.phone ?? c.mobile], ["담당 직원", c.staff], ["종목", c.bizItem], ["주소", c.address], ["최근 상담", c.lastConsult && `${c.lastConsult} ${c.lastConsultText?.slice(0, 60) ?? ""}`]];
  return (
    <div className="card p-4 xl:sticky xl:top-4">
      <div className="mb-2 flex items-center gap-2"><h2 className="h1">{c.name}</h2><Fav id={c.id} on={c.fav} /><Badge>{c.status}</Badge></div>
      {c.note && <p className="mb-3 rounded bg-amber-50 px-2 py-1.5 text-sm"><Badge>{c.note.level}</Badge> {c.note.title}{c.noteCount > 1 && ` 외 ${c.noteCount - 1}건`}</p>}
      <dl className="grid grid-cols-[80px_1fr] gap-y-1.5 text-sm">
        {info.map(([k, v]) => <div key={k} className="contents"><dt className="text-slate-500">{k}</dt><dd>{v || "-"}</dd></div>)}
      </dl>
      <div className="mt-3 grid grid-cols-5 gap-1 text-center">
        {TAX_TYPES.map((t) => <div key={t} className="rounded bg-slate-50 py-1.5"><p className="mb-1 text-[11px] text-slate-500">{TAX[t]}</p><Status s={c.st[t]} /></div>)}
      </div>
      <Link href={`/clients/${c.id}`} prefetch={false} className="btn btn-primary mt-4 w-full">상세정보 열기</Link>
    </div>
  );
}

const F0 = { staff: "", entity: "", book: "", tax: "", taxStatus: "", status: "", check: "" };

export function Explorer({ rows, home, canExport }: { rows: ClientRow[]; home?: boolean; canExport: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState(""), [by, setBy] = useState("all"), [f, setF] = useState(F0);
  const [sort, setSort] = useState<"name" | "bizNo" | "code">("name"), [size, setSize] = useState(home ? 20 : 50), [page, setPage] = useState(0), [sel, setSel] = useState<number | null>(null);
  const staff = useMemo(() => [...new Map(rows.filter((r) => r.staffId).map((r) => [r.staffId!, r.staff!]))].map(([value, label]) => ({ value, label })), [rows]);
  const list = useMemo(() => rows.filter((c) =>
    (!q.trim() || hit(c, by, q.trim())) &&
    (!f.staff || (f.staff === "none" ? !c.staffId : c.staffId === Number(f.staff))) && (!f.entity || c.entity === f.entity) && (!f.status || c.status === f.status) &&
    (!f.book || { Y: c.bookkeeping === true, N: c.bookkeeping === false, U: c.bookkeeping === null }[f.book]) &&
    (!f.tax || (c.st[f.tax as keyof typeof TAX] !== null && (!f.taxStatus || c.st[f.tax as keyof typeof TAX] === f.taxStatus))) &&
    (!f.check || (f.check === "note" ? c.noteCount > 0 : c.dup || !c.bizNo)),
  ).sort((a, b) => (a[sort] ?? "힣").localeCompare(b[sort] ?? "힣", "ko", { numeric: true })), [rows, q, by, f, sort]);
  const pages = Math.max(1, Math.ceil(list.length / size)), p = Math.min(page, pages - 1), view = list.slice(p * size, p * size + size);
  const set = (k: keyof typeof F0) => (e: React.ChangeEvent<HTMLSelectElement>) => { setF({ ...f, [k]: e.target.value, ...(k === "tax" ? { taxStatus: "" } : {}) }); setPage(0); };
  const reset = () => { setQ(""); setBy("all"); setF(F0); setPage(0); setSel(null); };
  const dirty = !!q || by !== "all" || Object.values(f).some(Boolean);
  const picked = home ? (rows.find((r) => r.id === sel) ?? (q ? list[0] : undefined)) : undefined;

  return (
    <div className="space-y-3">
      <div className="card space-y-3 p-4">
        <div className="flex flex-wrap gap-2">
          <select className="input input-auto" aria-label="검색 조건" value={by} onChange={(e) => setBy(e.target.value)}><Options options={BY} /></select>
          <input autoFocus={home} type="search" aria-label="거래처 검색" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); setSel(null); }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing && q && list[0]) router.push(`/clients/${list[0].id}`); }}
            placeholder="상호, 사업자번호, 대표자, 전화번호, 담당자, 코드 (초성 검색 가능: ㄱㄴㄷ)" className={`input min-w-52 flex-1 ${home ? "py-3 text-lg" : ""}`} />
          <button className="btn" onClick={reset} disabled={!dirty}>초기화</button>
        </div>
        {home && <div className="space-y-2">
          <Chips title="최근 조회" rows={rows.filter((r) => r.viewedAt).sort((a, b) => b.viewedAt - a.viewedAt).slice(0, 8)} />
          <Chips title="★ 즐겨찾기" rows={rows.filter((r) => r.fav)} />
        </div>}
        <div className="flex flex-wrap gap-2">
          <select className="input input-auto" aria-label="담당 직원" value={f.staff} onChange={set("staff")}><Options empty="담당 전체" options={[...staff, { value: "none", label: "미지정" }]} /></select>
          <select className="input input-auto" aria-label="사업자 구분" value={f.entity} onChange={set("entity")}><Options empty="개인·법인" options={["개인", "법인"]} /></select>
          <select className="input input-auto" aria-label="기장 여부" value={f.book} onChange={set("book")}><Options empty="기장 전체" options={[{ value: "Y", label: "기장" }, { value: "N", label: "비기장" }, { value: "U", label: "기장 미확인" }]} /></select>
          <select className="input input-auto" aria-label="신고업무" value={f.tax} onChange={set("tax")}><Options empty="신고업무 전체" options={TAX_TYPES.map((t) => ({ value: t, label: TAX[t] }))} /></select>
          {f.tax && <select className="input input-auto" aria-label="신고 상태" value={f.taxStatus} onChange={set("taxStatus")}><Options empty="상태 전체" options={STATUSES} /></select>}
          <select className="input input-auto" aria-label="거래 상태" value={f.status} onChange={set("status")}><Options empty="거래상태 전체" options={CLIENT_STATUSES} /></select>
          <select className="input input-auto" aria-label="확인 항목" value={f.check} onChange={set("check")}><Options empty="확인 항목" options={[{ value: "note", label: "특이사항 있음" }, { value: "dup", label: "사업자번호 확인 필요" }]} /></select>
        </div>
      </div>

      <div className={picked ? "grid items-start gap-3 xl:grid-cols-[1fr_380px]" : ""}>
        <section className="card min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
            <p aria-live="polite" className="h2">거래처 {list.length}곳{list.length !== rows.length && <span className="font-normal text-slate-400"> / 전체 {rows.length}곳</span>}</p>
            <div className="flex flex-wrap gap-2">
              <select className="input input-auto" aria-label="정렬" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><Options options={[{ value: "name", label: "상호 가나다순" }, { value: "bizNo", label: "사업자번호순" }, { value: "code", label: "코드순" }]} /></select>
              <select className="input input-auto" aria-label="페이지당 건수" value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(0); }}><Options options={[20, 50, 100, 500].map((n) => ({ value: n, label: `${n}건씩` }))} /></select>
              {canExport && <form method="post" action="/api/export/clients"><input type="hidden" name="ids" value={list.map((c) => c.id).join(",")} /><button className="btn" disabled={!list.length}>엑셀 다운로드</button></form>}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr>{["", "코드", "상호명", "사업자번호", "대표자", "구분", "전화번호", "담당", "기장", ...TAX_TYPES.slice(0, 4).map((t) => TAX[t]), "최근 상담", "특이사항"].map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
              <tbody>{view.map((c) => (
                <tr key={c.id} className={`cursor-pointer ${picked?.id === c.id ? "bg-navy-50" : ""}`} onClick={() => (home ? setSel(c.id) : router.push(`/clients/${c.id}`))} onDoubleClick={() => router.push(`/clients/${c.id}`)}>
                  <td><Fav id={c.id} on={c.fav} /></td><td className="text-slate-500">{c.code}</td>
                  <td><Link prefetch={false} href={`/clients/${c.id}`} className="link" onClick={(e) => e.stopPropagation()}>{c.name}</Link> {c.status !== "거래중" && <Badge>{c.status}</Badge>}</td>
                  <td className="tabular-nums">{fmtBiz(c.bizNo) || <Badge tone="긴급">없음</Badge>} {c.dup && <Badge tone="중요">중복</Badge>}</td>
                  <td>{c.ceo}</td><td>{c.entity}</td><td className="tabular-nums">{c.phone ?? c.mobile}</td><td>{c.staff ?? <span className="text-slate-300">미지정</span>}</td>
                  <td>{c.bookkeeping === null ? <span className="text-slate-300">미확인</span> : c.bookkeeping ? "기장" : "비기장"}</td>
                  {TAX_TYPES.slice(0, 4).map((t) => <td key={t}><Status s={c.st[t]} /></td>)}
                  <td className="tabular-nums">{c.lastConsult}</td><td title={c.note?.title}>{c.note && <Badge tone={c.note.level}>{`${c.note.level} ${c.noteCount}`}</Badge>}</td>
                </tr>))}</tbody>
            </table>
            {!list.length && <p className="empty">조건에 맞는 거래처가 없습니다.</p>}
          </div>
          {pages > 1 && <div className="flex items-center justify-center gap-3 py-3 text-sm">
            <button className="btn btn-sm" disabled={p === 0} onClick={() => setPage(p - 1)}>이전</button>{p + 1} / {pages}<button className="btn btn-sm" disabled={p >= pages - 1} onClick={() => setPage(p + 1)}>다음</button>
          </div>}
        </section>
        {picked && <Preview c={picked} />}
      </div>
    </div>
  );
}

// 상담·메모·특이사항 목록 (서버 컴포넌트)
import Link from "next/link";
import { deleteConsult, deleteMemo, deleteNote, saveConsult, saveMemo, saveNote } from "@/app/actions/clients";
import { CONSULT_STATUSES, dateTime, LEVELS, METHODS, today } from "@/lib/const";
import { ActionButton, ModalForm, ModalView } from "./forms";
import { Badge, Input, Select, Text, toOpts } from "./ui";

type P = { id: number; name: string; code?: string | null }[];
type Consult = {
  id: number; clientId: number; date: string; time: string | null; method: string; userId: number; content: string; request: string | null; action: string | null; followUp: string | null; nextDate: string | null; status: string;
  user: { name: string }; client?: { name: string }; history: { id: number; before: string; userName: string; createdAt: Date }[];
};

export function ConsultButton({ clientId, c, staff, me, clients }: { clientId: number | null; c?: Consult; staff: P; me: number; clients?: P }) {
  return (
    <ModalForm label={c ? "수정" : "상담 등록"} className={c ? "btn btn-sm" : "btn btn-primary"} title={c ? "상담기록 수정" : "상담기록 등록"} action={saveConsult.bind(null, clientId, c?.id ?? null)} draftKey={c ? undefined : `consult-${me}-${clientId ?? "new"}`}>
      {!clientId && !c && <Select wide label="거래처" name="clientId" required empty="선택" options={toOpts(clients ?? [])} />}
      <Input label="상담일자" name="date" type="date" required defaultValue={c?.date ?? today()} /><Input label="상담시간" name="time" type="time" defaultValue={c?.time ?? ""} />
      <Select label="상담방법" name="method" defaultValue={c?.method ?? "전화"} options={METHODS} />
      <Select label="상담자" name="userId" defaultValue={c?.userId ?? me} options={c && !staff.some((s) => s.id === c.userId) ? [...toOpts(staff), { value: c.userId, label: c.user.name }] : toOpts(staff)} />
      <Text label="상담내용" name="content" required rows={4} defaultValue={c?.content ?? ""} /><Text label="고객 요청사항" name="request" rows={2} defaultValue={c?.request ?? ""} />
      <Text label="처리내용" name="action" rows={2} defaultValue={c?.action ?? ""} /><Text label="후속 조치사항" name="followUp" rows={2} defaultValue={c?.followUp ?? ""} />
      <Input label="다음 상담 예정일" name="nextDate" type="date" defaultValue={c?.nextDate ?? ""} /><Select label="처리 상태" name="status" defaultValue={c?.status ?? "미처리"} options={CONSULT_STATUSES} />
    </ModalForm>
  );
}

const LINES: [keyof Consult, string][] = [["request", "요청"], ["action", "처리"], ["followUp", "후속"]];

export function ConsultList({ list, staff, me, editable }: { list: Consult[]; staff: P; me: number; editable: boolean }) {
  if (!list.length) return <p className="empty">상담기록이 없습니다.</p>;
  return <ul className="divide-y divide-slate-100">{list.map((c) => (
    <li key={c.id} className="px-4 py-3">
      <div className="mb-1 flex flex-wrap items-center gap-2 text-sm">
        {c.client && <Link prefetch={false} className="link" href={`/clients/${c.clientId}?tab=consult`}>{c.client.name}</Link>}
        <b className="tabular-nums">{c.date} {c.time}</b><span className="text-slate-500">{c.method} · {c.user.name}</span><Badge>{c.status}</Badge>
        {c.nextDate && c.status !== "처리완료" && <span className={`text-xs ${c.nextDate <= today() ? "font-semibold text-red-600" : "text-blue-700"}`}>다음 상담 {c.nextDate}</span>}
        <span className="ml-auto flex gap-1">
          {c.history.length > 0 && <ModalView label={`이력 ${c.history.length}`} title="수정 전 내용">
            <ul className="space-y-3">{c.history.map((h) => {
              const b = JSON.parse(h.before) as Consult;
              return <li key={h.id} className="rounded border border-slate-200 p-3 text-sm"><p className="mb-1 text-xs text-slate-500">{dateTime(h.createdAt)} {h.userName} 수정</p><p className="text-xs">{b.date} · {b.method} · {b.status}</p><p className="whitespace-pre-wrap">{b.content}</p>{LINES.map(([k, l]) => b[k] ? <p key={k}><b>{l}</b> {String(b[k])}</p> : null)}</li>;
            })}</ul>
          </ModalView>}
          {editable && <><ConsultButton clientId={c.clientId} c={c} staff={staff} me={me} /><ActionButton className="btn btn-sm btn-danger" confirm="이 상담기록을 삭제할까요?" action={deleteConsult.bind(null, c.id)}>삭제</ActionButton></>}
        </span>
      </div>
      <p className="whitespace-pre-wrap">{c.content}</p>
      {LINES.map(([k, l]) => c[k] ? <p key={k} className="mt-0.5 whitespace-pre-wrap text-sm text-slate-600"><b className="mr-1 text-navy-700">{l}</b>{String(c[k])}</p> : null)}
    </li>))}</ul>;
}

type Memo = { id: number; clientId: number; content: string; updatedAt: Date; user: { name: string }; client?: { name: string } };
export function MemoButton({ clientId, m }: { clientId: number; m?: Memo }) {
  return <ModalForm label={m ? "수정" : "메모 추가"} className={m ? "btn btn-sm" : "btn btn-primary"} title="메모" action={saveMemo.bind(null, clientId, m?.id ?? null)}><Text label="내용" name="content" required rows={5} defaultValue={m?.content ?? ""} /></ModalForm>;
}
export function MemoList({ list, editable }: { list: Memo[]; editable: boolean }) {
  if (!list.length) return <p className="empty">메모가 없습니다.</p>;
  return <ul className="divide-y divide-slate-100">{list.map((m) => (
    <li key={m.id} className="px-4 py-3"><div className="mb-1 flex items-center gap-2 text-xs text-slate-500">{m.client && <Link prefetch={false} className="link text-sm" href={`/clients/${m.clientId}?tab=consult`}>{m.client.name}</Link>}{dateTime(m.updatedAt)} · {m.user.name}
      {editable && <span className="ml-auto flex gap-1"><MemoButton clientId={m.clientId} m={m} /><ActionButton className="btn btn-sm btn-danger" confirm="이 메모를 삭제할까요?" action={deleteMemo.bind(null, m.id)}>삭제</ActionButton></span>}</div>
      <p className="whitespace-pre-wrap">{m.content}</p></li>))}</ul>;
}

type Note = { id: number; clientId: number; date: string; title: string; content: string | null; level: string; updatedAt: Date; user: { name: string }; client?: { name: string } };
export function NoteButton({ clientId, n, clients }: { clientId: number | null; n?: Note; clients?: P }) {
  return (
    <ModalForm label={n ? "수정" : "특이사항 등록"} className={n ? "btn btn-sm" : "btn btn-primary"} title="특이사항" action={saveNote.bind(null, clientId, n?.id ?? null)}>
      {!clientId && !n && <Select wide label="거래처" name="clientId" required empty="선택" options={toOpts(clients ?? [])} />}
      <Input wide label="제목" name="title" required defaultValue={n?.title ?? ""} /><Input label="등록일" name="date" type="date" defaultValue={n?.date ?? today()} /><Select label="중요도" name="level" defaultValue={n?.level ?? "중요"} options={LEVELS} />
      <Text label="상세 내용" name="content" rows={4} defaultValue={n?.content ?? ""} />
    </ModalForm>
  );
}
export const byLevel = <T extends { level: string; date: string }>(l: T[]) => [...l].sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || b.date.localeCompare(a.date));
export function NoteList({ list, editable }: { list: Note[]; editable: boolean }) {
  if (!list.length) return <p className="empty">특이사항이 없습니다.</p>;
  return <ul className="divide-y divide-slate-100">{byLevel(list).map((n) => (
    <li key={n.id} className="px-4 py-3"><div className="flex flex-wrap items-center gap-2"><Badge>{n.level}</Badge>{n.client && <Link prefetch={false} className="link" href={`/clients/${n.clientId}?tab=notes`}>{n.client.name}</Link>}<b>{n.title}</b><span className="text-xs text-slate-500">{n.date} · {n.user.name} · 수정 {dateTime(n.updatedAt)}</span>
      {editable && <span className="ml-auto flex gap-1"><NoteButton clientId={n.clientId} n={n} /><ActionButton className="btn btn-sm btn-danger" confirm="이 특이사항을 삭제할까요?" action={deleteNote.bind(null, n.id)}>삭제</ActionButton></span>}</div>
      {n.content && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{n.content}</p>}</li>))}</ul>;
}

/** 변경 이력 */
export type Log = { id: number; createdAt: Date; userName: string; action: string; summary: string; detail: string | null };

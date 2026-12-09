import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteClient, deleteContact, saveContact } from "@/app/actions/clients";
import { AuditList } from "@/components/audit-list";
import { ClientForm, MarkViewed } from "@/components/client-form";
import { Fav } from "@/components/explorer";
import { DocImport } from "@/components/doc-import";
import { FileList, FileUpload } from "@/components/files";
import { FilingTable, NewFiling } from "@/components/filings";
import { ActionButton, ModalForm } from "@/components/forms";
import { byLevel, ConsultButton, ConsultList, MemoButton, MemoList, NoteButton, NoteList } from "@/components/records";
import { Badge, Card, Input } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { FILE_ACCEPT } from "@/lib/files";
import { can, CLOSED, dateTime, dday, fmtBiz, isTaxType, TAX, TAX_TYPES } from "@/lib/const";
import { prisma } from "@/lib/prisma";
import { currentStatus, getFilings, getStaff } from "@/lib/queries";

const TABS = [["summary", "요약"], ["basic", "기본정보"], ["consult", "상담 및 메모"], ["notes", "특이사항"], ["filings", "세무신고 이력"], ["files", "첨부파일"], ["history", "변경 이력"]] as const;

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser();
  const id = Number((await params).id), sp = await searchParams;
  if (!Number.isInteger(id)) notFound();
  const c = await prisma.client.findUnique({
    where: { id, deletedAt: null },
    include: {
      assignment: { include: { user: true } }, contacts: true, favorites: { where: { userId: u.id } },
      files: { include: { user: { select: { name: true } } }, orderBy: { id: "desc" } },
      notes: { include: { user: { select: { name: true } } } }, memos: { include: { user: { select: { name: true } } }, orderBy: { updatedAt: "desc" } },
      consultations: { where: { deletedAt: null }, include: { user: { select: { name: true } }, history: { orderBy: { id: "desc" } } }, orderBy: [{ date: "desc" }, { time: "desc" }, { id: "desc" }] },
    },
  });
  if (!c) notFound();
  const [filings, staff, logs, tasks, siblings, sameBiz] = await Promise.all([
    getFilings({}, id), getStaff(),
    prisma.auditLog.findMany({ where: { clientId: id }, orderBy: { id: "desc" }, take: 200 }),
    prisma.filingTask.findMany({ where: { filing: { clientId: id } }, include: { filing: true }, orderBy: { id: "desc" }, take: 8 }),
    c.ownerGroup ? prisma.client.findMany({ where: { ownerGroup: c.ownerGroup, deletedAt: null, NOT: { id } }, select: { id: true, name: true } }) : [],
    c.bizNo ? prisma.client.findMany({ where: { bizNo: c.bizNo, deletedAt: null, NOT: { id } }, select: { id: true, name: true, code: true } }) : [],
  ]);
  const tab = TABS.find(([k]) => k === sp.tab)?.[0] ?? "summary";
  const ed = { client: can(u.role, "client.edit"), consult: can(u.role, "consult.edit"), filing: can(u.role, "filing.edit") };
  const cur = currentStatus(filings), open = filings.filter((f) => !CLOSED.includes(f.status));
  const notes = byLevel(c.notes), top = notes.filter((n) => n.level !== "일반"), todo = c.consultations.filter((x) => x.status !== "처리완료");
  const next = open.find((f) => f.dueDate);
  const years = [...new Set(filings.map((f) => f.year))].sort((a, b) => b - a);
  const year = Number(sp.year) || 0, type = isTaxType(sp.type) ? sp.type : undefined;
  const recentFilings = [...filings].reverse().slice(0, 6);
  const info: [string, string | null | undefined][] = [["사업자번호", fmtBiz(c.bizNo) || "없음"], ["대표자", c.ceo], ["유형", [c.entity, c.taxKind].filter(Boolean).join(" · ")], ["전화", c.phone ?? c.mobile], ["담당 직원", c.assignment?.user.name ?? "미지정"]];
  const fl = (p: Record<string, string | number>) => `/clients/${id}?` + new URLSearchParams({ tab: "filings", ...(year ? { year: String(year) } : {}), ...(type ? { type } : {}), ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v)])) });

  return (
    <div className="space-y-3">
      <MarkViewed id={id} />
      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold text-navy-900">{c.name}</h1><Fav id={id} on={c.favorites.length > 0} /><Badge>{c.status}</Badge><span className="text-sm text-slate-400">{c.code}</span>
          <span className="ml-auto flex gap-1.5">{(ed.consult || can(u.role, "books.edit")) && <DocImport clientId={id} canBooks={can(u.role, "books.edit")} canMemo={ed.consult} />}<Link prefetch={false} className="btn btn-sm" href={`/journal?client=${id}`}>분개장</Link><Link prefetch={false} className="btn btn-sm" href={`/analysis?client=${id}`}>재무분석</Link></span>
          {can(u.role, "client.delete") && <span><ActionButton className="btn btn-sm btn-danger" confirm={`'${c.name}' 거래처를 삭제할까요? 시스템 설정에서 복원할 수 있습니다.`} action={deleteClient.bind(null, id)} to="/clients">거래처 삭제</ActionButton></span>}
        </div>
        <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">{info.map(([k, v]) => <div key={k} className="flex gap-1.5"><dt className="text-slate-500">{k}</dt><dd className="font-medium">{v || "-"}</dd></div>)}</dl>
        {sameBiz.length > 0 && <p className="mt-2 text-sm text-amber-700">같은 사업자번호로 등록된 거래처: {sameBiz.map((x) => <Link key={x.id} prefetch={false} className="link mr-2" href={`/clients/${x.id}`}>{x.code} {x.name}</Link>)}</p>}
        {siblings.length > 0 && <p className="mt-1 text-sm text-slate-500">같은 대표자의 다른 거래처: {siblings.map((x) => <Link key={x.id} prefetch={false} className="link mr-2" href={`/clients/${x.id}`}>{x.name}</Link>)}</p>}
        {top.map((n) => <p key={n.id} className={`mt-2 rounded px-3 py-1.5 text-sm ${n.level === "긴급" ? "bg-red-50" : "bg-amber-50"}`}><Badge>{n.level}</Badge> <b>{n.title}</b> {n.content}</p>)}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{TAX_TYPES.map((t) => {
        const f = cur[t];
        return <Link key={t} href={fl({ type: t })} className="card p-3 hover:border-navy-600"><p className="text-xs text-slate-500">{TAX[t]}</p>
          {f ? <><p className="my-1 flex gap-1"><Badge>{f.status}</Badge>{f.late && f.status !== "지연" && <Badge>지연</Badge>}</p><p className="text-xs text-slate-500">{f.year} {f.period}{!CLOSED.includes(f.status) && f.dueDate && ` · ${dday(f.dueDate)}`}</p></> : <p className="mt-1 text-sm text-slate-300">등록 없음</p>}</Link>;
      })}</div>

      <nav className="flex gap-1 overflow-x-auto border-b border-slate-200">{TABS.map(([k, l]) => <Link key={k} href={`/clients/${id}?tab=${k}`} scroll={false} aria-current={tab === k ? "page" : undefined} className={`whitespace-nowrap border-b-2 px-4 py-2 text-sm ${tab === k ? "border-navy-700 font-bold text-navy-800" : "border-transparent text-slate-500 hover:text-navy-700"}`}>{l}{k === "files" && c.files.length > 0 && <span className="ml-1 text-xs text-slate-400">{c.files.length}</span>}</Link>)}</nav>

      {tab === "summary" && <>
        <div className="grid gap-3 lg:grid-cols-3">
          <Card title="최근 상담" right={ed.consult && <ConsultButton clientId={id} staff={staff} me={u.id} />}>{c.consultations[0] ? <><p className="mb-1 text-xs text-slate-500">{c.consultations[0].date} · {c.consultations[0].method} · {c.consultations[0].user.name} <Badge>{c.consultations[0].status}</Badge></p><p className="line-clamp-4 whitespace-pre-wrap">{c.consultations[0].content}</p></> : <p className="text-slate-400">상담기록이 없습니다.</p>}</Card>
          <Card title="최근 메모" right={ed.consult && <MemoButton clientId={id} />}>{c.memos[0] ? <><p className="mb-1 text-xs text-slate-500">{dateTime(c.memos[0].updatedAt)} · {c.memos[0].user.name}</p><p className="line-clamp-4 whitespace-pre-wrap">{c.memos[0].content}</p></> : <p className="text-slate-400">메모가 없습니다.</p>}</Card>
          <Card title="특이사항" right={ed.consult && <NoteButton clientId={id} />}>{notes.length ? <ul className="space-y-1">{notes.slice(0, 4).map((n) => <li key={n.id}><Badge>{n.level}</Badge> {n.title}</li>)}</ul> : <p className="text-slate-400">특이사항이 없습니다.</p>}</Card>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          <Card title="다음 신고예정일">{next ? <p><b className="text-lg">{next.dueDate}</b> <span className={next.late ? "font-semibold text-red-600" : "text-navy-700"}>{dday(next.dueDate)}</span><br />{TAX[next.taxType]} {next.year} {next.period} <Badge>{next.status}</Badge></p> : <p className="text-slate-400">예정된 신고가 없습니다.</p>}</Card>
          <Card title={`미처리 업무 ${open.length + todo.length}건`}>{open.length + todo.length ? <ul className="space-y-1 text-sm">{open.slice(0, 4).map((f) => <li key={f.id}>{TAX[f.taxType]} {f.year} {f.period} <Badge>{f.status}</Badge> <span className={f.late ? "text-red-600" : "text-slate-400"}>{dday(f.dueDate)}</span></li>)}{todo.slice(0, 3).map((x) => <li key={x.id}>상담 {x.date} <Badge>{x.status}</Badge> {x.content.slice(0, 30)}</li>)}</ul> : <p className="text-slate-400">모두 처리했습니다.</p>}</Card>
        </div>
        <Card title="최근 신고이력" pad={false}><FilingTable rows={recentFilings} staff={staff} editable={ed.filing} hideClient /></Card>
        <div className="grid gap-3 lg:grid-cols-2">
          <Card title="최근 상담이력" pad={false}><ConsultList list={c.consultations.slice(0, 5)} staff={staff} me={u.id} editable={ed.consult} /></Card>
          <Card title="업무 처리 내역" pad={false}>{tasks.length ? <ul className="divide-y divide-slate-100 text-sm">{tasks.map((t) => <li key={t.id} className="flex flex-wrap gap-2 px-4 py-2"><span className="tabular-nums text-slate-500">{dateTime(t.createdAt)}</span>{isTaxType(t.filing.taxType) && TAX[t.filing.taxType]} {t.filing.year} {t.filing.period} {t.fromStatus && <><Badge>{t.fromStatus}</Badge>→</>}<Badge>{t.toStatus}</Badge><span className="text-slate-500">{t.userName}</span></li>)}</ul> : <p className="empty">처리 내역이 없습니다.</p>}</Card>
        </div>
      </>}

      {tab === "basic" && <>
        <Card title="기본정보"><ClientForm key={id} c={c} staff={staff} staffId={c.assignment?.userId} editable={ed.client} /></Card>
        <Card title="추가 연락처" pad={false} right={ed.client && <ModalForm label="연락처 추가" title="연락처 추가" action={saveContact.bind(null, id)}><Input label="이름" name="name" required /><Input label="직책" name="position" /><Input label="전화번호" name="phone" /><Input label="이메일" name="email" type="email" /></ModalForm>}>
          {c.contacts.length ? <table className="tbl"><tbody>{c.contacts.map((x) => <tr key={x.id}><td>{x.name}</td><td>{x.position}</td><td>{x.phone}</td><td>{x.email}</td><td className="text-right">{ed.client && <ActionButton className="btn btn-sm btn-danger" confirm="삭제할까요?" action={deleteContact.bind(null, x.id)}>삭제</ActionButton>}</td></tr>)}</tbody></table> : <p className="empty">등록된 추가 연락처가 없습니다.</p>}
        </Card>
      </>}
      {tab === "consult" && <div className="grid items-start gap-3 xl:grid-cols-[3fr_2fr]">
        <Card title={`상담기록 ${c.consultations.length}건`} pad={false} right={ed.consult && <ConsultButton clientId={id} staff={staff} me={u.id} />}><ConsultList list={c.consultations} staff={staff} me={u.id} editable={ed.consult} /></Card>
        <Card title={`메모 ${c.memos.length}건`} pad={false} right={ed.consult && <MemoButton clientId={id} />}><MemoList list={c.memos} editable={ed.consult} /></Card>
      </div>}
      {tab === "notes" && <Card title={`특이사항 ${notes.length}건`} pad={false} right={ed.consult && <NoteButton clientId={id} />}><NoteList list={notes} editable={ed.consult} /></Card>}
      {tab === "filings" && <Card title="세무신고 이력" pad={false} right={ed.filing && <NewFiling key={type} clientId={id} staff={staff} taxType={type} />}>
        <div className="flex flex-wrap gap-1 px-4 py-2">{[0, ...years].map((y) => <Link key={y} href={fl({ year: y })} className={`btn btn-sm ${y === year ? "btn-primary" : ""}`}>{y ? `${y}년` : "전체 연도"}</Link>)}<span className="mx-2" />{["", ...TAX_TYPES].map((t) => <Link key={t} href={fl({ type: t })} className={`btn btn-sm ${t === (type ?? "") ? "btn-primary" : ""}`}>{isTaxType(t) ? TAX[t] : "전체 종류"}</Link>)}</div>
        <FilingTable rows={filings.filter((f) => (!year || f.year === year) && (!type || f.taxType === type))} staff={staff} editable={ed.filing} hideClient />
      </Card>}
      {tab === "files" && <Card title={`첨부파일 ${c.files.length}건`} pad={false}>
        {ed.consult && <FileUpload clientId={id} accept={FILE_ACCEPT} />}
        <FileList editable={ed.consult} list={c.files.map((f) => ({ id: f.id, fileName: f.fileName, size: f.size, note: f.note, createdAt: dateTime(f.createdAt), user: f.user?.name ?? "-" }))} />
      </Card>}
      {tab === "history" && <Card title="변경 이력" pad={false}><AuditList list={logs} /></Card>}
    </div>
  );
}

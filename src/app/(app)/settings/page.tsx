import { backupNow, changePassword, restoreNow, saveSettings } from "@/app/actions/account";
import { restoreClient } from "@/app/actions/clients";
import { AuditList } from "@/components/audit-list";
import { ActionButton, ActionForm } from "@/components/forms";
import { Card, Head, Input } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { listBackups } from "@/lib/backup";
import { can, dateTime, fmtBiz } from "@/lib/const";
import { prisma } from "@/lib/prisma";
import { getSoonDays } from "@/lib/queries";

export default async function Page() {
  const u = await requireUser();
  const admin = can(u.role, "system.manage"), canRestore = can(u.role, "client.delete");
  const [days, logs, deleted] = await Promise.all([getSoonDays(), admin ? prisma.auditLog.findMany({ orderBy: { id: "desc" }, take: 200 }) : [], canRestore ? prisma.client.findMany({ where: { deletedAt: { not: null } } }) : []]);
  const backups = admin ? await listBackups() : [];
  return <>
    <Head title="시스템 설정" />
    <div className="space-y-3">
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="내 비밀번호 변경"><ActionForm action={changePassword} submit="변경" reset><Input label="현재 비밀번호" name="current" type="password" required autoComplete="current-password" /><Input label="새 비밀번호 (8자 이상)" name="password" type="password" minLength={8} required autoComplete="new-password" /></ActionForm></Card>
        {admin && <Card title="알림 기준"><ActionForm action={saveSettings} className=""><Input label="마감 며칠 전부터 '임박'으로 표시" name="soonDays" type="number" min={1} max={60} defaultValue={days} /></ActionForm></Card>}
      </div>
      {admin && <Card title="데이터 백업 및 복구" pad={false} right={<ActionButton className="btn btn-primary" action={backupNow}>지금 백업</ActionButton>}>
        <p className="px-4 py-2 text-xs text-slate-500">백업은 Supabase DB 안에 저장됩니다(첨부파일 본문·로그인 세션 제외). 중요한 백업은 다운로드해 별도 장소에도 보관하고, Supabase 대시보드의 자동 백업도 함께 확인하세요. 복구 직전 상태는 자동으로 백업됩니다.</p>
        {backups.length ? <table className="tbl"><tbody>{backups.map((b) => <tr key={b.id}><td>{dateTime(b.createdAt)}</td><td>{b.kind === "before-restore" ? "복구 전 자동 백업" : "수동 백업"}{b.userName && <span className="text-xs text-slate-400"> · {b.userName}</span>}</td><td>표 {b.tables}개 · {b.rows.toLocaleString()}행</td><td>{Math.max(1, Math.round(b.size / 1024))} KB</td><td className="text-right"><span className="inline-flex gap-1"><a className="btn btn-sm" href={`/api/backup/${b.id}`}>다운로드</a><ActionButton className="btn btn-sm btn-danger" confirm={`${dateTime(b.createdAt)} 상태로 전체 데이터를 되돌립니다. 이후 입력한 내용은 사라집니다. 계속할까요?`} action={restoreNow.bind(null, b.id)} to="/login">복구</ActionButton></span></td></tr>)}</tbody></table> : <p className="empty">아직 백업이 없습니다.</p>}
      </Card>}
      {deleted.length > 0 && <Card title="삭제된 거래처" pad={false}><table className="tbl"><tbody>{deleted.map((c) => <tr key={c.id}><td>{c.name}</td><td>{fmtBiz(c.bizNo)}</td><td>{dateTime(c.deletedAt!)} 삭제</td><td className="text-right"><ActionButton className="btn btn-sm" action={restoreClient.bind(null, c.id)}>복원</ActionButton></td></tr>)}</tbody></table></Card>}
      {admin && <Card title="시스템 변경 이력 (최근 200건)" pad={false}><AuditList list={logs} /></Card>}
    </div>
  </>;
}

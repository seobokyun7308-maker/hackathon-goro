import { addDepartment, deleteDepartment, saveUser } from "@/app/actions/account";
import { ActionButton, ActionForm, ModalForm } from "@/components/forms";
import { Card, Head, Input, Select, toOpts } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { ROLES, type Role } from "@/lib/const";
import { prisma } from "@/lib/prisma";

const ROLE_INFO: [Role, string][] = [["ADMIN", "모든 기능"], ["TAX", "사용자 관리·백업을 제외한 모든 기능"], ["STAFF", "거래처·상담·신고·일정 등록과 수정, 엑셀 다운로드 (거래처 삭제·엑셀 업로드 제외)"], ["VIEWER", "조회만 가능"]];

export default async function Page() {
  await requireUser("user.manage");
  const [users, deps] = await Promise.all([prisma.user.findMany({ include: { department: true }, orderBy: { id: "asc" }, omit: { passwordHash: true } }), prisma.department.findMany({ orderBy: { name: "asc" } })]);
  const form = (u?: (typeof users)[number]) => <>
    {!u && <Input label="아이디" name="loginId" required />}<Input label="이름" name="name" required defaultValue={u?.name} />
    <Select label="권한" name="role" defaultValue={u?.role ?? "STAFF"} options={Object.entries(ROLES).map(([value, label]) => ({ value, label }))} />
    <Select label="부서" name="departmentId" defaultValue={u?.departmentId ?? ""} empty="없음" options={toOpts(deps)} />
    <Input label={u ? "새 비밀번호 (바꿀 때만)" : "비밀번호 (8자 이상)"} name="password" type="password" minLength={8} required={!u} autoComplete="new-password" />
    {u && <Select label="사용 여부" name="active" defaultValue={u.active ? "1" : "0"} options={[{ value: "1", label: "사용" }, { value: "0", label: "사용 중지" }]} />}
  </>;
  return <>
    <Head title="사용자 관리"><ModalForm label="사용자 추가" title="사용자 추가" action={saveUser.bind(null, null)}>{form()}</ModalForm></Head>
    <div className="space-y-3">
      <Card pad={false}><table className="tbl"><thead><tr>{["아이디", "이름", "권한", "부서", "상태", ""].map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{users.map((u) => <tr key={u.id}><td>{u.loginId}</td><td>{u.name}</td><td>{ROLES[u.role as Role]}</td><td>{u.department?.name}</td><td>{u.active ? "사용" : "중지"}</td><td className="text-right"><ModalForm label="수정" className="btn btn-sm" title={`${u.name} 수정`} action={saveUser.bind(null, u.id)}>{form(u)}</ModalForm></td></tr>)}</tbody></table></Card>
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="권한 안내"><dl className="space-y-1 text-sm">{ROLE_INFO.map(([r, t]) => <div key={r}><dt className="inline font-semibold">{ROLES[r]}</dt> <dd className="inline text-slate-600">{t}</dd></div>)}</dl></Card>
        <Card title="부서"><ul className="mb-3 space-y-1">{deps.map((d) => <li key={d.id} className="flex justify-between">{d.name}<ActionButton className="btn btn-sm btn-danger" confirm="부서를 삭제할까요?" action={deleteDepartment.bind(null, d.id)}>삭제</ActionButton></li>)}</ul><ActionForm action={addDepartment} submit="부서 추가" reset className=""><Input label="부서명" name="name" required /></ActionForm></Card>
      </div>
    </div>
  </>;
}

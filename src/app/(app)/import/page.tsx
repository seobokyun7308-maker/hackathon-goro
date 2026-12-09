import Link from "next/link";
import { discardImport, rollbackNow } from "@/app/actions/imports";
import { ActionButton } from "@/components/forms";
import { Uploader } from "@/components/import-ui";
import { Card, Head } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { dateTime, fmtBiz } from "@/lib/const";
import { prisma } from "@/lib/prisma";
import { validateClients } from "@/lib/queries";

const IMPORT_STATUS: Record<string, string> = { UPLOADED: "열 확인 대기", PREVIEW: "미리보기", APPLIED: "반영 완료", ROLLED_BACK: "되돌림" };

export default async function Page() {
  await requireUser("excel.import");
  const [logs, v] = await Promise.all([prisma.excelImportLog.findMany({ orderBy: { id: "desc" }, take: 100, include: { user: { select: { name: true } } } }), validateClients()]);
  type C = (typeof v.noBiz)[number];
  const link = (c: C) => <Link key={c.id} prefetch={false} className="link mr-3 inline-block" href={`/clients/${c.id}?tab=basic`}>{c.code} {c.name}</Link>;
  const checks: [string, C[]][] = [["사업자등록번호 없음", v.noBiz], ["사업자등록번호 검증 오류", v.badBiz], ["개인인데 법인 번호대", v.entity], ["과세유형 없음", v.noTaxKind], ["대표자명 없음", v.noCeo], ["연락처 없음", v.noPhone]];
  return <>
    <Head title="세무사랑Pro 엑셀 연동" desc="세무사랑Pro에서 내려받은 엑셀(.xlsx)로 거래처와 신고 이력을 갱신합니다." />
    <div className="space-y-3">
      <Card title="엑셀 업로드"><Uploader /></Card>
      <Card title="업로드 이력" pad={false}>
        {logs.length ? <table className="tbl"><thead><tr>{["일시", "파일", "종류", "상태", "결과", "작업자", ""].map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{logs.map((l) => <tr key={l.id}>
          <td className="tabular-nums">{dateTime(l.createdAt)}</td><td><Link className="link" href={`/import/${l.id}`}>{l.fileName}</Link></td><td>{l.target === "FILING" ? "신고 이력" : "거래처"}</td><td>{IMPORT_STATUS[l.status]}</td><td>{l.message}</td><td>{l.user?.name ?? "초기 구축"}</td>
          <td>{l.status === "APPLIED" && l.user && <ActionButton className="btn btn-sm btn-danger" confirm="이 업로드로 바뀐 내용을 되돌릴까요? 이후 직접 수정한 내용은 유지됩니다." action={rollbackNow.bind(null, l.id)}>되돌리기</ActionButton>}{(l.status === "UPLOADED" || l.status === "PREVIEW") && <ActionButton className="btn btn-sm" confirm="이 업로드를 취소할까요?" action={discardImport.bind(null, l.id)}>취소</ActionButton>}</td></tr>)}</tbody></table> : <p className="empty">업로드 이력이 없습니다.</p>}
      </Card>
      <Card title={`데이터 검증 결과 (전체 ${v.total}곳)`}>
        <div className="space-y-3 text-sm">
          <details open><summary className="font-semibold">사업자등록번호 중복 {v.dup.length}그룹</summary><ul className="mt-1 space-y-1 pl-4">{v.dup.map((g) => <li key={g[0].bizNo}><span className="mr-2 tabular-nums text-slate-500">{fmtBiz(g[0].bizNo)}</span>{g.map(link)}</li>)}</ul></details>
          {checks.map(([t, l]) => <details key={t}><summary className={l.length ? "font-semibold" : "text-slate-400"}>{t} {l.length}곳</summary><p className="mt-1 pl-4">{l.map(link)}</p></details>)}
        </div>
      </Card>
    </div>
  </>;
}

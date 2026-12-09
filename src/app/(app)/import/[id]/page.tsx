import Link from "next/link";
import { notFound } from "next/navigation";
import { MappingForm, PreviewTable } from "@/components/import-ui";
import { Card, Head } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { autoMap, guessTarget, parseExcel, type Table } from "@/lib/excel";
import type { Mapping, Target } from "@/lib/fields";
import type { Diff } from "@/lib/importer";
import { getBlob } from "@/lib/blob";
import { prisma } from "@/lib/prisma";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ h?: string }> }) {
  await requireUser("excel.import");
  const id = Number((await params).id) || 0;
  const log = await prisma.excelImportLog.findUnique({ where: { id }, include: { details: { orderBy: { rowNo: "asc" } } } });
  if (!log) notFound();
  const live = log.status === "UPLOADED" || log.status === "PREVIEW";
  const config = JSON.parse(log.config) as { sheet?: string; headerRow?: number; taxType?: string; mapping?: Mapping };
  const h = Number((await searchParams).h) || config.headerRow || undefined;
  let tables: Table[] = [];
  if (live) try { const b = await getBlob(log.storedAs); if (b) tables = await parseExcel(b, h); } catch { /* 원본 파일이 없으면 아래 안내 */ }
  // 머리글 행을 바꾸면 이전 열 연결은 버립니다.
  const saved = log.status === "PREVIEW" && h === config.headerRow ? { ...config, target: log.target as Target } : {};
  return <>
    <Head title={log.fileName} desc={log.message ?? "열 연결을 확인하고 미리보기를 만든 뒤 반영하세요."}><Link className="btn" href="/import">목록으로</Link></Head>
    <div className="space-y-3">
      {live && (tables.length ? <Card title="1. 열 연결 확인"><MappingForm key={`${h}`} id={id} config={saved} tables={tables.map((t) => ({ sheet: t.sheet, layout: t.layout, headerRow: t.headerRow, headers: t.headers, count: t.rows.length, target: guessTarget(t.headers), maps: { CLIENT: autoMap(t.headers, "CLIENT"), FILING: autoMap(t.headers, "FILING") } }))} /></Card> : <Card><p className="text-red-600">원본 파일을 읽을 수 없습니다. 다시 업로드해 주세요.</p></Card>)}
      {log.details.length > 0 && <Card title={live ? "2. 미리보기 확인 후 반영" : "반영 결과"} pad={false}><PreviewTable key={log.details[0].id + log.status} id={id} target={log.target} live={log.status === "PREVIEW"} details={log.details.map((d) => ({ id: d.id, rowNo: d.rowNo, kind: d.kind, label: d.label, message: d.message, applied: d.applied, diff: JSON.parse(d.diff) as Diff[] }))} /></Card>}
    </div>
  </>;
}

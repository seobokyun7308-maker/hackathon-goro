import Link from "next/link";
import { Explorer } from "@/components/explorer";
import { Head } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/const";
import { getAlerts, getClientRows } from "@/lib/queries";

export default async function Home() {
  const u = await requireUser();
  const [rows, a] = await Promise.all([getClientRows(u.id), getAlerts()]);
  const alerts = [
    { n: a.late.length, t: "신고 지연", href: "/filings?group=late", c: "border-red-200 bg-red-50 text-red-700" },
    { n: a.soon.length, t: "마감 임박", href: "/filings?group=soon", c: "border-orange-200 bg-orange-50 text-orange-700" },
    { n: a.follow.length, t: "후속 상담 예정", href: "/consultations?view=follow", c: "border-blue-200 bg-blue-50 text-blue-700" },
  ].filter((x) => x.n);
  return <>
    <Head title="거래처 통합검색">
      {alerts.map((x) => <Link key={x.t} href={x.href} className={`rounded-md border px-3 py-1.5 text-sm font-semibold ${x.c}`}>{x.t} {x.n}건</Link>)}
      {can(u.role, "client.create") && <Link href="/clients/new" className="btn btn-primary">거래처 등록</Link>}
    </Head>
    <Explorer rows={rows} home canExport={can(u.role, "excel.export")} />
  </>;
}

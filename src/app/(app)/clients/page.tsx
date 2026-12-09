import Link from "next/link";
import { Explorer } from "@/components/explorer";
import { Head } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/const";
import { getClientRows } from "@/lib/queries";

export default async function Page() {
  const u = await requireUser();
  return <>
    <Head title="거래처 전체목록">{can(u.role, "client.create") && <Link href="/clients/new" className="btn btn-primary">거래처 등록</Link>}</Head>
    <Explorer rows={await getClientRows(u.id)} canExport={can(u.role, "excel.export")} />
  </>;
}

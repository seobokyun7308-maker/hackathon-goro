import { ClientForm } from "@/components/client-form";
import { Card, Head } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getStaff } from "@/lib/queries";

export default async function Page() {
  await requireUser("client.create");
  return <><Head title="거래처 등록" desc="같은 사업자등록번호는 중복 등록되지 않습니다." /><Card><ClientForm staff={await getStaff()} editable /></Card></>;
}

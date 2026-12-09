import { redirect } from "next/navigation";
import { login } from "@/app/actions/account";
import { ActionForm } from "@/components/forms";
import { Input } from "@/components/ui";
import { getUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function Page() {
  if (await getUser()) redirect("/");
  if (!(await prisma.user.count())) redirect("/setup");
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <div className="card w-full max-w-sm p-7">
        <h1 className="mb-5 text-xl font-bold text-navy-900">세무 거래처 관리</h1>
        <ActionForm action={login} submit="로그인" className="space-y-3">
          <Input label="아이디" name="loginId" required autoFocus autoComplete="username" />
          <Input label="비밀번호" name="password" type="password" required autoComplete="current-password" />
        </ActionForm>
      </div>
    </main>
  );
}

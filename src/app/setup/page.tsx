import { connection } from "next/server";
import { redirect } from "next/navigation";
import { setup } from "@/app/actions/account";
import { ActionForm } from "@/components/forms";
import { Input } from "@/components/ui";
import { prisma } from "@/lib/prisma";

export default async function Page() {
  await connection();
  if (await prisma.user.count()) redirect("/login");
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <div className="card w-full max-w-sm p-7">
        <h1 className="text-xl font-bold text-navy-900">관리자 계정 만들기</h1>
        <p className="mb-5 mt-1 text-sm text-slate-500">처음 한 번만 설정합니다. 직원 계정은 로그인 후 사용자 관리에서 추가하세요.</p>
        <ActionForm action={setup} submit="시작하기" className="space-y-3">
          <Input label="이름" name="name" required autoFocus />
          <Input label="아이디" name="loginId" required autoComplete="username" />
          <Input label="비밀번호 (8자 이상)" name="password" type="password" minLength={8} required autoComplete="new-password" />
        </ActionForm>
      </div>
    </main>
  );
}

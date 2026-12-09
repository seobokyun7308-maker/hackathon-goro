import { connection } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  // 빌드 시점이 아니라 요청마다 실행되도록 합니다.
  await connection();

  try {
    await prisma.user.count();
    return Response.json({ ok: true });
  } catch (error) {
    console.error(error);
    return Response.json({ ok: false }, { status: 503 });
  }
}

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const g = globalThis as unknown as { prisma?: PrismaClient; prismaClass?: unknown; prismaUrl?: string };

const url = process.env.DATABASE_URL;

function create() {
  if (!url) throw new Error("DATABASE_URL 환경변수가 없습니다. .env(로컬) 또는 Vercel 프로젝트 설정(Environment Variables)에 Supabase 접속 주소를 넣어 주세요.");
  // Supabase 트랜잭션 풀러(6543)는 서버리스용입니다. 인스턴스마다 연결을 적게 씁니다.
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url.replace(/[?&]pgbouncer=true/, ""), max: 5 }) });
}

// 개발 중 핫 리로드 때 DB 연결이 계속 늘어나지 않도록 재사용합니다.
// 스키마가 바뀌어 클라이언트가 새로 생성되었거나 접속 주소(.env)가 바뀌면 예전 연결은 버리고 새로 만듭니다.
export const prisma = g.prisma && g.prismaClass === PrismaClient && g.prismaUrl === url ? g.prisma : create();

if (process.env.NODE_ENV !== "production") { g.prisma = prisma; g.prismaClass = PrismaClient; g.prismaUrl = url; }

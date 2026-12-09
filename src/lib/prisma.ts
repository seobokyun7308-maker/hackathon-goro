import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";
import { DB_URL } from "./paths";

const g = globalThis as unknown as { prisma?: PrismaClient; prismaClass?: unknown };

// 개발 중 핫 리로드 때 DB 연결이 계속 늘어나지 않도록 재사용합니다.
// 스키마가 바뀌어 클라이언트가 새로 생성되면 예전 연결은 버리고 새로 만듭니다.
export const prisma =
  g.prisma && g.prismaClass === PrismaClient ? g.prisma : new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: DB_URL }) });

if (process.env.NODE_ENV !== "production") { g.prisma = prisma; g.prismaClass = PrismaClient; }

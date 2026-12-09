import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// 로컬에서는 .env를 읽습니다(Vercel 빌드는 프로젝트 환경변수를 씁니다).
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // 마이그레이션은 세션 풀러(DIRECT_URL, 5432)로 실행합니다. prisma generate에는 필요 없습니다.
  datasource: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "" },
});

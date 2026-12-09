// Supabase에 접속할 수 없을 때 이 PC에서 쓰는 로컬 PostgreSQL(PGlite) 서버.
// 데이터는 %LOCALAPPDATA%\hackathon-goro\pglite 에 보관됩니다(OneDrive 동기화 밖).
// 사용: npm run db:local   (켜 둔 채로 npm run dev)
// 앱은 .env.development.local 의 DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55432/postgres?sslmode=disable 로 접속합니다.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

const dir = path.join(process.env.LOCALAPPDATA ?? path.join(homedir(), ".local", "share"), "hackathon-goro", "pglite");
mkdirSync(dir, { recursive: true });
const cli = path.join("node_modules", "@electric-sql", "pglite-socket", "dist", "scripts", "server.js");
const child = spawn(process.execPath, [cli, `--db=${dir}`, "--port=55432", "--max-connections=20"], { stdio: "inherit" });
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => child.kill(s));
child.on("exit", (code) => process.exit(code ?? 0));

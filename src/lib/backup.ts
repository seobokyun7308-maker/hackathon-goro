import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { BACKUP_DIR, DB_FILE } from "./paths";

const NAME = /^(manual|before-restore)-\d{8}-\d{9}\.db$/;

export function listBackups() {
  return readdirSync(BACKUP_DIR).filter((f) => NAME.test(f))
    .map((f) => { const s = statSync(path.join(BACKUP_DIR, f)); return { file: f, size: s.size, at: s.mtime }; })
    .sort((a, b) => +b.at - +a.at);
}
export function backupPath(file: string) {
  const p = path.join(BACKUP_DIR, file);
  if (!NAME.test(file) || !existsSync(p)) throw new Error("백업 파일을 찾을 수 없습니다.");
  return p;
}
export function createBackup(kind: "manual" | "before-restore") {
  const t = new Date(Date.now() + 9 * 36e5).toISOString().replace(/[-:.Z]/g, "").replace("T", "-");
  const file = `${kind}-${t}.db`;
  const db = new Database(DB_FILE);
  try {
    db.prepare("VACUUM INTO ?").run(path.join(BACKUP_DIR, file));
  } finally {
    db.close();
  }
  return file;
}

/** 현재 DB를 먼저 백업한 뒤, 선택한 백업의 모든 표를 한 번에 되돌립니다. 실패하면 원래대로 유지됩니다. */
export function restoreBackup(file: string) {
  const src = backupPath(file);
  createBackup("before-restore");
  const db = new Database(DB_FILE, { timeout: 15_000 });
  try {
    db.pragma("foreign_keys = OFF");
    db.prepare("ATTACH DATABASE ? AS bak").run(src);
    const schema = (s: string) =>
      db.prepare(`SELECT name, sql FROM ${s}.sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name <> '_prisma_migrations' ORDER BY name`).all() as { name: string; sql: string }[];
    const now = schema("main");
    if (JSON.stringify(now) !== JSON.stringify(schema("bak"))) throw new Error("백업의 데이터 구조가 현재 프로그램과 달라 복구할 수 없습니다.");
    db.transaction(() => {
      for (const { name } of now) {
        db.exec(`DELETE FROM main."${name}"`);
        if (name !== "sessions") db.exec(`INSERT INTO main."${name}" SELECT * FROM bak."${name}"`);
      }
    }).immediate();
  } finally {
    db.close();
  }
}

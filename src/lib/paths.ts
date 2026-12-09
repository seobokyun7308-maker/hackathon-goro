import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

// 거래처 정보가 OneDrive로 동기화되지 않도록 프로젝트 폴더 밖에 저장합니다.
export const DATA_DIR =
  process.env.GORO_DATA_DIR ??
  path.join(process.env.LOCALAPPDATA ?? path.join(homedir(), ".local", "share"), "hackathon-goro");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
export const BACKUP_DIR = path.join(DATA_DIR, "backups");
export const FILE_DIR = path.join(DATA_DIR, "files");
export const DB_FILE = path.join(DATA_DIR, "app.db");
export const DB_URL = "file:" + DB_FILE.split(path.sep).join("/");

for (const d of [UPLOAD_DIR, BACKUP_DIR, FILE_DIR]) mkdirSync(/*turbopackIgnore: true*/ d, { recursive: true });

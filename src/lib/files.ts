import { randomUUID } from "node:crypto";
import { unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { audit } from "./audit";
import { FILE_DIR } from "./paths";
import { prisma } from "./prisma";

export const FILE_MAX = 30 * 1024 * 1024;
/** 업무 문서만 받습니다. 실행 파일·스크립트는 막습니다. */
export const FILE_EXTS = [
  ".xlsx", ".xls", ".csv", ".pdf", ".hwp", ".hwpx", ".doc", ".docx", ".ppt", ".pptx", ".txt",
  ".png", ".jpg", ".jpeg", ".gif", ".bmp", ".tif", ".tiff", ".zip",
];
export const FILE_ACCEPT = FILE_EXTS.join(",");

const ext = (name: string) => path.extname(name).toLowerCase();
/** 화면에 보일 파일 이름: 경로 구분자와 제어 문자를 없앱니다. */
export const cleanName = (name: string) =>
  path.basename(name.replaceAll("\\", "/")).replace(/[\u0000-\u001f\u007f"]/g, "").trim().slice(0, 200) || "file";

export function checkFile(name: string, size: number): string | null {
  if (!FILE_EXTS.includes(ext(name))) return `${ext(name) || "확장자 없는"} 파일은 올릴 수 없습니다. (가능: ${FILE_EXTS.join(" ")})`;
  if (size > FILE_MAX) return `${FILE_MAX / 1024 / 1024}MB 이하 파일만 올릴 수 있습니다.`;
  if (size === 0) return "빈 파일입니다.";
  return null;
}

/** 저장 이름은 서버가 만든 uuid라 경로 조작이 불가능합니다. */
export function filePath(storedAs: string) {
  if (!/^[0-9a-f-]{36}\.[a-z0-9]{1,5}$/.test(storedAs)) throw new Error("bad name");
  return path.join(FILE_DIR, storedAs);
}

export async function saveClientFile(clientId: number, name: string, data: Uint8Array, user: { id: number; name: string }, note?: string | null) {
  const fileName = cleanName(name);
  const err = checkFile(fileName, data.byteLength);
  if (err) throw new Error(err);
  const storedAs = randomUUID() + ext(fileName);
  await writeFile(filePath(storedAs), data);
  try {
    const f = await prisma.clientFile.create({ data: { clientId, fileName, storedAs, size: data.byteLength, note: note || null, userId: user.id } });
    await audit(user.name, "첨부", "file", `파일 ${fileName}`, { entityId: f.id, clientId });
    return f;
  } catch (e) {
    await unlink(filePath(storedAs)).catch(() => {});
    throw e;
  }
}


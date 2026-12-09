import { randomUUID } from "node:crypto";
import { prisma } from "./prisma";

// 파일 본문 저장소(Supabase blobs 표). 서버 디스크가 없는 배포 환경(Vercel)에서도 파일이 유지됩니다.
// id는 서버가 만든 uuid(+확장자)라 사용자가 경로·이름을 조작할 수 없습니다.

/** Vercel 함수는 요청 본문이 4.5MB로 제한되어 그보다 작게 받습니다. 직접 운영하는 서버에서는 30MB까지. */
export const UPLOAD_MAX = process.env.VERCEL ? 4 * 1024 * 1024 : 30 * 1024 * 1024;
export const mb = (n: number) => `${Math.round(n / 1024 / 1024)}MB`;

const ID = /^[0-9a-f-]{36}(\.[a-z0-9]{1,5})?$/;

export async function putBlob(data: Uint8Array, ext = "", db: Pick<typeof prisma, "blob"> = prisma) {
  const id = randomUUID() + (/^\.[a-z0-9]{1,5}$/.test(ext) ? ext : "");
  await db.blob.create({ data: { id, data: Buffer.from(data), size: data.byteLength } });
  return id;
}
export async function getBlob(id: string) {
  if (!ID.test(id)) return null;
  const b = await prisma.blob.findUnique({ where: { id } });
  return b ? new Uint8Array(b.data) : null;
}
export async function deleteBlob(id: string) {
  if (ID.test(id)) await prisma.blob.deleteMany({ where: { id } });
}

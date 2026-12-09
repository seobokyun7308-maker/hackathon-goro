import { createHash, randomBytes, scrypt as _scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { can, type Perm } from "./const";
import { prisma } from "./prisma";

const scrypt = promisify(_scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;
const HOURS = 12;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return salt.toString("hex") + ":" + (await scrypt(pw, salt, 64)).toString("hex");
}
export async function verifyPassword(pw: string, stored: string) {
  const [s, h] = stored.split(":");
  return timingSafeEqual(Buffer.from(h, "hex"), await scrypt(pw, Buffer.from(s, "hex"), 64));
}
export async function startSession(userId: number) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + HOURS * 36e5);
  await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await prisma.session.create({ data: { tokenHash: sha(token), userId, expiresAt } });
  (await cookies()).set("sid", token, {
    httpOnly: true, sameSite: "lax", path: "/", expires: expiresAt, secure: process.env.COOKIE_SECURE === "1" || !!process.env.VERCEL,
  });
}
export async function endSession() {
  const jar = await cookies();
  const t = jar.get("sid")?.value;
  if (t) await prisma.session.deleteMany({ where: { tokenHash: sha(t) } });
  jar.delete("sid");
}
export const getUser = cache(async () => {
  const t = (await cookies()).get("sid")?.value;
  if (!t) return null;
  const s = await prisma.session.findUnique({ where: { tokenHash: sha(t) }, include: { user: true } });
  if (!s || s.expiresAt < new Date() || !s.user.active) return null;
  const { id, name, role, loginId } = s.user;
  return { id, name, role, loginId };
});
export type SessionUser = NonNullable<Awaited<ReturnType<typeof getUser>>>;

/** 모든 업무 화면의 첫 줄에서 호출합니다. */
export async function requireUser(perm?: Perm): Promise<SessionUser> {
  const u = await getUser();
  if (!u) redirect((await prisma.user.count()) ? "/login" : "/setup");
  if (perm && !can(u.role, perm)) notFound();
  return u;
}

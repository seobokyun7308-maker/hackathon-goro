"use server";
import { redirect } from "next/navigation";
import { AppError, need, pick, run, str } from "@/lib/action";
import { audit } from "@/lib/audit";
import { endSession, hashPassword, startSession, verifyPassword } from "@/lib/auth";
import { createBackup, restoreBackup } from "@/lib/backup";
import { ROLES, type Result } from "@/lib/const";
import { prisma } from "@/lib/prisma";

const checkPw = (pw: string) => {
  if (pw.length < 8 || pw.length > 200) throw new AppError("비밀번호는 8자 이상으로 정해 주세요.");
};

export async function setup(fd: FormData): Promise<Result> {
  try {
    const loginId = need(fd, "loginId", "아이디"), name = need(fd, "name", "이름"), pw = String(fd.get("password") ?? "");
    checkPw(pw);
    const passwordHash = await hashPassword(pw);
    const user = await prisma.$transaction(async (tx) => {
      if (await tx.user.count()) throw new AppError("이미 초기 설정이 끝났습니다. 로그인해 주세요.");
      return tx.user.create({ data: { loginId, name, passwordHash, role: "ADMIN" } });
    });
    await audit(name, "등록", "user", "최초 관리자 계정 생성", { entityId: user.id });
    await startSession(user.id);
  } catch (e) {
    if (e instanceof AppError) return { ok: false, message: e.message };
    throw e;
  }
  redirect("/");
}

const fails = new Map<string, { n: number; until: number }>();
export async function login(fd: FormData): Promise<Result> {
  const loginId = str(fd, "loginId", 100) ?? "", pw = String(fd.get("password") ?? "").slice(0, 200);
  const f = fails.get(loginId);
  if (f && f.n >= 5 && f.until > Date.now()) return { ok: false, message: "로그인에 여러 번 실패했습니다. 5분 뒤 다시 시도해 주세요." };
  const u = await prisma.user.findUnique({ where: { loginId } });
  if (!u || !u.active || !(await verifyPassword(pw, u.passwordHash))) {
    if (fails.size > 1000) fails.clear();
    fails.set(loginId, { n: (f && f.until > Date.now() ? f.n : 0) + 1, until: Date.now() + 300_000 });
    return { ok: false, message: "아이디 또는 비밀번호가 맞지 않습니다." };
  }
  fails.delete(loginId);
  await startSession(u.id);
  redirect("/");
}

export async function logout() {
  await endSession();
  redirect("/login");
}

export async function changePassword(fd: FormData) {
  return run(null, async (u) => {
    const me = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    if (!(await verifyPassword(String(fd.get("current") ?? ""), me.passwordHash))) throw new AppError("현재 비밀번호가 맞지 않습니다.");
    const pw = String(fd.get("password") ?? "");
    checkPw(pw);
    await prisma.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(pw) } });
    await prisma.session.deleteMany({ where: { userId: u.id } });
    await startSession(u.id);
    await audit(u.name, "수정", "user", "비밀번호 변경", { entityId: u.id });
    return "비밀번호를 변경했습니다.";
  });
}

export async function saveUser(id: number | null, fd: FormData) {
  return run("user.manage", async (u) => {
    const name = need(fd, "name", "이름"), role = pick(str(fd, "role"), Object.keys(ROLES), "권한");
    const active = fd.get("active") !== "0", dep = Number(fd.get("departmentId")) || null, pw = String(fd.get("password") ?? "");
    if (pw || !id) checkPw(pw);
    const passwordHash = pw ? await hashPassword(pw) : undefined;
    if (id) {
      await prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id }, data: { name, role, active, departmentId: dep, passwordHash } });
        if (!(await tx.user.count({ where: { role: "ADMIN", active: true } }))) throw new AppError("사용 중인 관리자가 최소 한 명 있어야 합니다.");
      });
      if (id !== u.id && (passwordHash || !active)) await prisma.session.deleteMany({ where: { userId: id } });
    } else {
      const loginId = need(fd, "loginId", "아이디");
      await prisma.user.create({ data: { loginId, name, role, departmentId: dep, passwordHash: passwordHash! } });
    }
    await audit(u.name, id ? "수정" : "등록", "user", `사용자 ${name} (${ROLES[role as keyof typeof ROLES]})`, { entityId: id ?? undefined });
  });
}

export async function addDepartment(fd: FormData) {
  return run("user.manage", async (u) => {
    const name = need(fd, "name", "부서명");
    await prisma.department.create({ data: { name } });
    await audit(u.name, "등록", "department", `부서 ${name}`);
  });
}
export async function deleteDepartment(id: number) {
  return run("user.manage", async (u) => {
    const d = await prisma.department.delete({ where: { id } });
    await audit(u.name, "삭제", "department", `부서 ${d.name}`);
  });
}

export async function saveSettings(fd: FormData) {
  return run("system.manage", async (u) => {
    const n = Number(fd.get("soonDays"));
    if (!Number.isInteger(n) || n < 1 || n > 60) throw new AppError("마감 임박 기준은 1~60일로 입력해 주세요.");
    await prisma.setting.upsert({ where: { key: "soonDays" }, create: { key: "soonDays", value: String(n) }, update: { value: String(n) } });
    await audit(u.name, "수정", "setting", `마감 임박 기준 ${n}일`);
    return "저장했습니다.";
  });
}

export async function backupNow() {
  return run("system.manage", async (u) => {
    const b = await createBackup("manual", u.name);
    await audit(u.name, "백업", "system", `백업 #${b.id} (표 ${b.tables}개, ${b.rows.toLocaleString()}행)`);
    return "백업을 만들었습니다.";
  });
}
export async function restoreNow(id: number): Promise<Result> {
  const r = await run("system.manage", async (u) => {
    try {
      await restoreBackup(id, u.name);
    } catch (e) {
      throw new AppError(e instanceof Error ? e.message : "복구하지 못했습니다.");
    }
    await audit(u.name, "복구", "system", `백업 #${id}에서 복구`);
    return "복구했습니다. 다시 로그인해 주세요.";
  });
  return r;
}

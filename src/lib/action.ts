import { revalidatePath } from "next/cache";
import { getUser, type SessionUser } from "./auth";
import { can, isDate, type Perm, type Result } from "./const";

export class AppError extends Error {}

/** 서버 액션 공통 처리: 로그인·권한 확인, 오류 메시지, 화면 갱신 */
export async function run(perm: Perm | null, fn: (u: SessionUser) => Promise<Result | string | void>): Promise<Result> {
  const u = await getUser();
  if (!u) return { ok: false, message: "로그인이 만료되었습니다. 다시 로그인해 주세요." };
  if (perm && !can(u.role, perm)) return { ok: false, message: "이 작업을 할 권한이 없습니다." };
  try {
    const r = await fn(u);
    revalidatePath("/", "layout");
    return typeof r === "string" ? { ok: true, message: r } : (r ?? { ok: true });
  } catch (e) {
    if (e instanceof AppError) return { ok: false, message: e.message };
    const code = (e as { code?: string }).code;
    if (code === "P2002") return { ok: false, message: "이미 등록된 데이터입니다 (중복)." };
    if (code === "P2025") return { ok: false, message: "대상을 찾을 수 없습니다. 화면을 새로고침해 주세요." };
    console.error(e);
    return { ok: false, message: "처리하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }
}

export const str = (fd: FormData, k: string, max = 5000) => {
  const v = fd.get(k);
  return (typeof v === "string" ? v.trim().slice(0, max) : "") || null;
};
export const need = (fd: FormData, k: string, label: string) => {
  const v = str(fd, k);
  if (!v) throw new AppError(`${label}을(를) 입력해 주세요.`);
  return v;
};
export const date = (fd: FormData, k: string, label: string) => {
  const v = str(fd, k);
  if (v && !isDate(v)) throw new AppError(`${label} 날짜가 올바르지 않습니다.`);
  return v;
};
export const pick = (v: string | null, list: readonly string[], label: string) => {
  if (!v || !list.includes(v)) throw new AppError(`${label} 값이 올바르지 않습니다.`);
  return v;
};

"use server";
import { AppError, date, need, pick, run, str } from "@/lib/action";
import { audit, changes } from "@/lib/audit";
import { getUser } from "@/lib/auth";
import { CLIENT_STATUSES, CONSULT_STATUSES, digits, LEVELS, METHODS, TAX_KIND_OPTIONS, validBiz, today } from "@/lib/const";
import { filePath } from "@/lib/files";
import { prisma } from "@/lib/prisma";
import { unlink } from "node:fs/promises";
import { maskRrn } from "@/lib/privacy";

const tri = (fd: FormData, k: string) => ({ Y: true, N: false })[String(fd.get(k))] ?? null;
const opt = (v: string | null, list: string[], label: string) => (v ? pick(v, list, label) : null);

export async function saveClient(id: number | null, fd: FormData) {
  return run(id ? "client.edit" : "client.create", async (u) => {
    const old = id ? await prisma.client.findUniqueOrThrow({ where: { id, deletedAt: null } }) : null;
    const bizNo = digits(str(fd, "bizNo")) || null;
    if (bizNo && bizNo !== old?.bizNo && !validBiz(bizNo)) throw new AppError("사업자등록번호가 올바르지 않습니다. 숫자 10자리를 확인해 주세요.");
    if (bizNo && bizNo !== old?.bizNo) {
      const dup = await prisma.client.findFirst({ where: { bizNo, deletedAt: null, NOT: { id: id ?? 0 } } });
      if (dup) throw new AppError(`이미 등록된 사업자등록번호입니다: ${dup.code ?? ""} ${dup.name}`);
    }
    const code = str(fd, "code", 30);
    if (code && code !== old?.code && (await prisma.client.findUnique({ where: { code } }))) throw new AppError("이미 사용 중인 거래처 코드입니다.");
    const entity = opt(str(fd, "entity"), ["개인", "법인"], "법인/개인");
    const corpNo = digits(str(fd, "corpNo")) || null;
    if (corpNo && entity !== "법인") throw new AppError("법인등록번호는 법인 거래처만 입력할 수 있습니다. 주민등록번호는 저장하지 마세요.");
    const data = {
      code, bizNo, entity, name: need(fd, "name", "상호명"),
      // 엑셀 원본이 "110111-1234567" 형식이라 같은 형식을 유지합니다.
      corpNo: corpNo && corpNo.length === 13 ? `${corpNo.slice(0, 6)}-${corpNo.slice(6)}` : corpNo,
      taxKind: opt(str(fd, "taxKind"), TAX_KIND_OPTIONS, "과세유형"),
      status: pick(str(fd, "status") ?? "거래중", CLIENT_STATUSES, "계약 상태"),
      openDate: date(fd, "openDate", "개업일"), closeDate: date(fd, "closeDate", "폐업일"), bookkeepStart: date(fd, "bookkeepStart", "기장 시작일"),
      bookkeeping: tri(fd, "bookkeeping"), withholding: tri(fd, "withholding"),
      ...Object.fromEntries(["ceo", "zip", "address", "bizType", "bizItem", "taxOffice", "phone", "mobile", "fax", "email", "contactName", "contactPhone", "note"].map((k) => [k, str(fd, k, k === "note" ? 5000 : 300)])),
    };
    const staff = Number(fd.get("staffId")) || null;
    if (staff && !(await prisma.user.count({ where: { id: staff } }))) throw new AppError("담당 직원을 찾을 수 없습니다.");
    const newId = await prisma.$transaction(async (tx) => {
      // 번호가 그대로면 기존 고유키(원본 중복은 null)를 유지합니다.
      const bizNoKey = old && old.bizNo === bizNo ? old.bizNoKey : bizNo;
      const c = id ? await tx.client.update({ where: { id }, data: { ...data, bizNoKey } }) : await tx.client.create({ data: { ...data, bizNoKey } });
      const prev = await tx.clientAssignment.findUnique({ where: { clientId: c.id } });
      const diff = old ? changes(old, data) : [];
      if ((prev?.userId ?? null) !== staff) {
        if (staff) await tx.clientAssignment.upsert({ where: { clientId: c.id }, create: { clientId: c.id, userId: staff }, update: { userId: staff } });
        else await tx.clientAssignment.delete({ where: { clientId: c.id } });
        diff.push({ field: "담당 직원", from: prev?.userId ?? null, to: staff });
      }
      if (!old || diff.length) await audit(u.name, old ? "수정" : "등록", "client", `거래처 ${c.name}`, { entityId: c.id, clientId: c.id, detail: old ? diff : undefined, tx });
      return c.id;
    });
    return { ok: true, id: newId, message: "저장했습니다." };
  });
}

export async function deleteClient(id: number) {
  return run("client.delete", async (u) => {
    const old = await prisma.client.findUniqueOrThrow({ where: { id, deletedAt: null } });
    // 같은 번호·코드로 다시 등록할 수 있게 고유키를 비웁니다. 값은 감사기록에 남깁니다.
    await prisma.client.update({ where: { id }, data: { deletedAt: new Date(), code: null, bizNoKey: null } });
    await audit(u.name, "삭제", "client", `거래처 ${old.name}`, { entityId: id, clientId: id, detail: { code: old.code, bizNo: old.bizNo, bizNoKey: old.bizNoKey } });
  });
}
export async function restoreClient(id: number) {
  return run("client.delete", async (u) => {
    const c = await prisma.client.findUniqueOrThrow({ where: { id } });
    if (!c.deletedAt) throw new AppError("삭제된 거래처가 아닙니다.");
    const log = await prisma.auditLog.findFirst({ where: { entity: "client", entityId: id, action: "삭제" }, orderBy: { id: "desc" } });
    const was = JSON.parse(log?.detail ?? "{}") as { code?: string; bizNoKey?: string };
    const code = was.code && !(await prisma.client.findUnique({ where: { code: was.code } })) ? was.code : null;
    if (was.bizNoKey && (await prisma.client.findUnique({ where: { bizNoKey: was.bizNoKey } }))) throw new AppError("같은 사업자등록번호의 거래처가 이미 있어 복원할 수 없습니다.");
    await prisma.client.update({ where: { id }, data: { deletedAt: null, code, bizNoKey: was.bizNoKey ?? null } });
    await audit(u.name, "복원", "client", `거래처 ${c.name}`, { entityId: id, clientId: id });
  });
}

export async function toggleFavorite(clientId: number) {
  return run(null, async (u) => {
    const { count } = await prisma.favorite.deleteMany({ where: { userId: u.id, clientId } });
    if (!count) await prisma.favorite.create({ data: { userId: u.id, clientId } });
  });
}
export async function markViewed(clientId: number) {
  const u = await getUser();
  if (!u) return;
  const k = { userId: u.id, clientId };
  await prisma.recentView.upsert({ where: { userId_clientId: k }, create: k, update: { viewedAt: new Date() } }).catch(() => {});
}

export async function assignStaff(clientIds: number[], userId: number | null, withFilings: boolean) {
  return run("client.edit", async (u) => {
    const user = userId ? await prisma.user.findUniqueOrThrow({ where: { id: userId } }) : null;
    await prisma.$transaction(async (tx) => {
      for (const clientId of clientIds) {
        if (userId) await tx.clientAssignment.upsert({ where: { clientId }, create: { clientId, userId }, update: { userId } });
        else await tx.clientAssignment.deleteMany({ where: { clientId } });
        await audit(u.name, "담당자 변경", "client", `담당 직원 → ${user?.name ?? "미지정"}`, { entityId: clientId, clientId, tx });
      }
      if (withFilings) await tx.taxFiling.updateMany({ where: { clientId: { in: clientIds }, status: { notIn: ["신고완료", "제출완료", "해당없음"] } }, data: { assigneeId: userId } });
    }, { timeout: 60_000 });
    return `${clientIds.length}곳의 담당자를 변경했습니다.`;
  });
}

export async function saveContact(clientId: number, fd: FormData) {
  return run("client.edit", async (u) => {
    const c = await prisma.clientContact.create({ data: { clientId, name: need(fd, "name", "이름"), position: str(fd, "position"), phone: str(fd, "phone"), email: str(fd, "email") } });
    await audit(u.name, "등록", "contact", `연락처 ${c.name}`, { entityId: c.id, clientId });
  });
}
export async function deleteContact(id: number) {
  return run("client.edit", async (u) => {
    const c = await prisma.clientContact.delete({ where: { id } });
    await audit(u.name, "삭제", "contact", `연락처 ${c.name}`, { entityId: id, clientId: c.clientId });
  });
}

// ── 상담 ──
export async function saveConsult(clientId: number | null, id: number | null, fd: FormData) {
  return run("consult.edit", async (u) => {
    const userId = Number(fd.get("userId")) || u.id;
    if (!(await prisma.user.count({ where: { id: userId } }))) throw new AppError("상담자를 찾을 수 없습니다.");
    const data = {
      userId, date: date(fd, "date", "상담일자") ?? today(), time: str(fd, "time", 5), method: pick(str(fd, "method"), METHODS, "상담방법"),
      content: need(fd, "content", "상담내용"), request: str(fd, "request"), action: str(fd, "action"), followUp: str(fd, "followUp"),
      nextDate: date(fd, "nextDate", "다음 상담 예정일"), status: pick(str(fd, "status"), CONSULT_STATUSES, "처리 상태"),
    };
    await prisma.$transaction(async (tx) => {
      if (id) {
        const old = await tx.consultation.findUniqueOrThrow({ where: { id, deletedAt: null } });
        const diff = changes(old, data);
        if (!diff.length) return;
        await tx.consultationHistory.create({ data: { consultationId: id, before: JSON.stringify(old), userName: u.name } });
        await tx.consultation.update({ where: { id }, data });
        await audit(u.name, "수정", "consultation", `${old.date} 상담`, { entityId: id, clientId: old.clientId, detail: diff, tx });
      } else {
        const cid = clientId ?? Number(fd.get("clientId"));
        if (!cid) throw new AppError("거래처를 선택해 주세요.");
        const c = await tx.consultation.create({ data: { ...data, clientId: cid } });
        await audit(u.name, "등록", "consultation", `${data.date} 상담`, { entityId: c.id, clientId: cid, tx });
      }
    });
  });
}
export async function deleteConsult(id: number) {
  return run("consult.edit", async (u) => {
    const c = await prisma.consultation.update({ where: { id, deletedAt: null }, data: { deletedAt: new Date() } });
    await audit(u.name, "삭제", "consultation", `${c.date} 상담`, { entityId: id, clientId: c.clientId, detail: c });
  });
}

// ── 메모 ──
export async function saveMemo(clientId: number, id: number | null, fd: FormData) {
  return run("consult.edit", async (u) => {
    // 주민등록번호는 저장하지 않습니다: 붙여 넣은 글에 섞여 있으면 가린 뒤 저장합니다.
    const content = maskRrn(need(fd, "content", "메모")).text;
    if (id) {
      const old = await prisma.clientMemo.findUniqueOrThrow({ where: { id } });
      await prisma.clientMemo.update({ where: { id }, data: { content } });
      await audit(u.name, "수정", "memo", "메모", { entityId: id, clientId: old.clientId, detail: changes(old, { content }) });
    } else {
      const m = await prisma.clientMemo.create({ data: { clientId, content, userId: u.id } });
      await audit(u.name, "등록", "memo", "메모", { entityId: m.id, clientId });
    }
  });
}
export async function deleteMemo(id: number) {
  return run("consult.edit", async (u) => {
    const m = await prisma.clientMemo.delete({ where: { id } });
    await audit(u.name, "삭제", "memo", "메모", { entityId: id, clientId: m.clientId, detail: m });
  });
}

// ── 첨부파일 ──
export async function deleteFile(id: number) {
  return run("consult.edit", async (u) => {
    const f = await prisma.clientFile.delete({ where: { id } });
    await audit(u.name, "삭제", "file", `파일 ${f.fileName}`, { entityId: id, clientId: f.clientId, detail: { fileName: f.fileName, size: f.size } });
    await unlink(filePath(f.storedAs)).catch(() => {});
  });
}

// ── 특이사항 ──
export async function saveNote(clientId: number | null, id: number | null, fd: FormData) {
  return run("consult.edit", async (u) => {
    const data = { date: date(fd, "date", "등록일") ?? today(), title: need(fd, "title", "제목"), content: str(fd, "content"), level: pick(str(fd, "level"), LEVELS, "중요도") };
    if (id) {
      const old = await prisma.clientSpecialNote.findUniqueOrThrow({ where: { id } });
      await prisma.clientSpecialNote.update({ where: { id }, data });
      await audit(u.name, "수정", "note", `특이사항 ${data.title}`, { entityId: id, clientId: old.clientId, detail: changes(old, data) });
    } else {
      const cid = clientId ?? Number(fd.get("clientId"));
      if (!cid) throw new AppError("거래처를 선택해 주세요.");
      const n = await prisma.clientSpecialNote.create({ data: { ...data, clientId: cid, userId: u.id } });
      await audit(u.name, "등록", "note", `특이사항 ${data.title}`, { entityId: n.id, clientId: cid });
    }
  });
}
export async function deleteNote(id: number) {
  return run("consult.edit", async (u) => {
    const n = await prisma.clientSpecialNote.delete({ where: { id } });
    await audit(u.name, "삭제", "note", `특이사항 ${n.title}`, { entityId: id, clientId: n.clientId, detail: n });
  });
}

"use server";
import { AppError, date, pick, run, str } from "@/lib/action";
import { audit, changes } from "@/lib/audit";
import { CLOSED, DONE, isTaxType, KINDS, PERIODS, STATUSES, TAX, today, type TaxType } from "@/lib/const";
import { prisma } from "@/lib/prisma";

function keyOf(fd: FormData) {
  const taxType = str(fd, "taxType");
  if (!isTaxType(taxType)) throw new AppError("신고 종류를 선택해 주세요.");
  const year = Number(fd.get("year"));
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new AppError("귀속연도를 확인해 주세요.");
  return { taxType, year, period: pick(str(fd, "period"), PERIODS[taxType], "과세기간"), kind: pick(str(fd, "kind"), KINDS[taxType], "신고구분") };
}
const title = (f: { taxType: string; year: number; period: string; kind: string }) => `${TAX[f.taxType as TaxType]} ${f.year} ${f.period} ${f.kind}`;

export async function saveFiling(id: number | null, fd: FormData) {
  return run("filing.edit", async (u) => {
    const data = {
      dueDate: date(fd, "dueDate", "신고예정일"), internalDue: date(fd, "internalDue", "내부 마감일"), filedDate: date(fd, "filedDate", "신고일"),
      status: pick(str(fd, "status"), STATUSES, "상태"), assigneeId: Number(fd.get("assigneeId")) || null, note: str(fd, "note"),
    };
    await prisma.$transaction(async (tx) => {
      if (id) {
        const old = await tx.taxFiling.findUniqueOrThrow({ where: { id } });
        const diff = changes(old, data);
        if (!diff.length) return;
        await tx.taxFiling.update({ where: { id }, data });
        if (old.status !== data.status) await tx.filingTask.create({ data: { filingId: id, fromStatus: old.status, toStatus: data.status, userName: u.name } });
        await audit(u.name, "수정", "filing", title(old), { entityId: id, clientId: old.clientId, detail: diff, tx });
      } else {
        const clientId = Number(fd.get("clientId"));
        if (!clientId) throw new AppError("거래처를 선택해 주세요.");
        const k = keyOf(fd);
        const f = await tx.taxFiling.create({ data: { ...k, ...data, clientId } });
        await tx.filingTask.create({ data: { filingId: f.id, toStatus: f.status, userName: u.name } });
        await audit(u.name, "등록", "filing", title(f), { entityId: f.id, clientId, tx });
      }
    });
  });
}

export async function setFilingStatus(ids: number[], status: string) {
  return run("filing.edit", async (u) => {
    pick(status, STATUSES, "상태");
    await prisma.$transaction(async (tx) => {
      for (const f of await tx.taxFiling.findMany({ where: { id: { in: ids }, NOT: { status } } })) {
        // 완료로 바꾸면서 신고일이 비어 있으면 오늘 날짜를 넣습니다.
        const filedDate = DONE.includes(status) ? (f.filedDate ?? today()) : f.filedDate;
        await tx.taxFiling.update({ where: { id: f.id }, data: { status, filedDate } });
        await tx.filingTask.create({ data: { filingId: f.id, fromStatus: f.status, toStatus: status, userName: u.name } });
        await audit(u.name, "상태 변경", "filing", `${title(f)}: ${f.status} → ${status}`, { entityId: f.id, clientId: f.clientId, detail: changes(f, { status, filedDate }), tx });
      }
    }, { timeout: 60_000 });
  });
}

export async function setFilingAssignee(ids: number[], assigneeId: number | null) {
  return run("filing.edit", async (u) => {
    await prisma.$transaction(async (tx) => {
      for (const f of await tx.taxFiling.findMany({ where: { id: { in: ids } } })) {
        await tx.taxFiling.update({ where: { id: f.id }, data: { assigneeId } });
        await audit(u.name, "담당자 변경", "filing", title(f), { entityId: f.id, clientId: f.clientId, detail: changes(f, { assigneeId }), tx });
      }
    }, { timeout: 60_000 });
  });
}

export async function deleteFiling(id: number) {
  return run("filing.edit", async (u) => {
    const f = await prisma.taxFiling.delete({ where: { id } });
    await audit(u.name, "삭제", "filing", title(f), { entityId: id, clientId: f.clientId, detail: f });
  });
}

/** 신고일정 자동 등록: 선택한 거래처들에 같은 신고 일정을 한 번에 만듭니다. */
export async function generateFilings(fd: FormData) {
  return run("schedule.edit", async (u) => {
    const k = keyOf(fd);
    const dueDate = date(fd, "dueDate", "신고예정일");
    if (!dueDate) throw new AppError("신고예정일을 입력해 주세요.");
    const internalDue = date(fd, "internalDue", "내부 마감일"), ids = fd.getAll("clientIds").map(Number).filter(Boolean);
    if (!ids.length) throw new AppError("거래처를 한 곳 이상 선택해 주세요.");
    const n = await prisma.$transaction(async (tx) => {
      const s = await tx.taxSchedule.upsert({
        where: { taxType_year_period_kind: k }, create: { ...k, dueDate, internalDue }, update: {},
      });
      const have = new Set((await tx.taxFiling.findMany({ where: { ...k, clientId: { in: ids } }, select: { clientId: true } })).map((f) => f.clientId));
      const staff = new Map((await tx.clientAssignment.findMany()).map((a) => [a.clientId, a.userId]));
      let made = 0;
      for (const clientId of ids) {
        if (have.has(clientId)) continue;
        const f = await tx.taxFiling.create({ data: { ...k, clientId, dueDate, internalDue, scheduleId: s.id, assigneeId: staff.get(clientId) } });
        await tx.filingTask.create({ data: { filingId: f.id, toStatus: "예정", userName: u.name } });
        made++;
      }
      await audit(u.name, "일정 자동 등록", "schedule", `${title(k)}: ${made}건`, { entityId: s.id, tx });
      return made;
    }, { timeout: 60_000 });
    return `${n}건을 등록했습니다.` + (n < ids.length ? ` (이미 있는 ${ids.length - n}건은 제외)` : "");
  });
}

/** 공통 일정 변경: 아직 끝나지 않았고 개별로 고치지 않은 신고의 날짜도 함께 바꿉니다. */
export async function saveSchedule(id: number, fd: FormData) {
  return run("schedule.edit", async (u) => {
    const dueDate = date(fd, "dueDate", "신고예정일"), internalDue = date(fd, "internalDue", "내부 마감일"), note = str(fd, "note");
    if (!dueDate) throw new AppError("신고예정일을 입력해 주세요.");
    return prisma.$transaction(async (tx) => {
      const old = await tx.taxSchedule.findUniqueOrThrow({ where: { id } });
      await tx.taxSchedule.update({ where: { id }, data: { dueDate, internalDue, note } });
      const base = { scheduleId: id, status: { notIn: CLOSED } };
      const a = await tx.taxFiling.updateMany({ where: { ...base, dueDate: old.dueDate }, data: { dueDate } });
      await tx.taxFiling.updateMany({ where: { ...base, internalDue: old.internalDue }, data: { internalDue } });
      await audit(u.name, "일정 변경", "schedule", title(old), { entityId: id, detail: changes(old, { dueDate, internalDue, note }), tx });
      return `일정을 변경했습니다. (신고 ${a.count}건 반영)`;
    });
  });
}

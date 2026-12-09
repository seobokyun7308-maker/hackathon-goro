import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "./prisma";

export function audit(
  userName: string, action: string, entity: string, summary: string,
  x: { entityId?: number; clientId?: number; detail?: unknown; tx?: Prisma.TransactionClient } = {},
) {
  return (x.tx ?? prisma).auditLog.create({
    data: {
      userName, action, entity, summary, entityId: x.entityId, clientId: x.clientId,
      detail: x.detail === undefined ? null : JSON.stringify(x.detail),
    },
  });
}

/** 실제로 바뀐 항목만 추립니다. */
export function changes(before: object, after: object) {
  const b = before as Record<string, unknown>;
  return Object.entries(after)
    .filter(([k, v]) => (b[k] ?? null) !== (v ?? null))
    .map(([field, to]) => ({ field, from: b[field] ?? null, to: (to ?? null) as unknown }));
}

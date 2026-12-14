import type { AdminRole, Prisma } from '@prisma/client';
import { prisma } from '../../plugins/prisma.js';

const SECRET_KEYS = new Set([
  'password',
  'currentpassword',
  'newpassword',
  'passwordhash',
  'cookie',
  'recoverycode',
  'activationtoken',
  'token',
  'tokenhash',
  'code',
  'secret',
]);

export type AuditInput = {
  adminUserId?: string | null;
  eventId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  ip?: string | null;
  metadata?: Record<string, unknown> | null;
};

export function scrubAuditMetadata(value: unknown): Prisma.InputJsonValue | undefined {
  if (value == null) return undefined;
  const copy = structuredClone(value) as unknown;
  walk(copy);
  return copy as Prisma.InputJsonValue;
}

function walk(value: unknown): void {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    value.forEach(walk);
    return;
  }
  for (const key of Object.keys(value)) {
    if (SECRET_KEYS.has(key.toLowerCase())) {
      delete (value as Record<string, unknown>)[key];
      continue;
    }
    walk((value as Record<string, unknown>)[key]);
  }
}

export async function writeAudit(db: Prisma.TransactionClient | typeof prisma, input: AuditInput): Promise<void> {
  await db.adminAuditLog.create({
    data: {
      adminUserId: input.adminUserId ?? null,
      eventId: input.eventId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      ip: input.ip?.slice(0, 64) ?? null,
      metadata: scrubAuditMetadata(input.metadata ?? null),
    },
  });
}

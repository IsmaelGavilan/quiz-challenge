import type { RateLimitKind } from '@prisma/client';
import { prisma } from '../../plugins/prisma.js';
import { AppError } from '../../utils/errors.js';

const WINDOW_MS = 15 * 60 * 1000;
// El centro sale por una sola red. 500 altas en 15 minutos caben en esa IP.
const REGISTER_IP_LIMIT = 500;
export const RECOVER_IP_LIMIT = 8;
export const RECOVER_CODE_LIMIT = 12;
export const ADMIN_LOGIN_IP_LIMIT = 8;
export const ADMIN_LOGIN_NAME_LIMIT = 12;

function limited(): AppError {
  return new AppError(429, 'RATE_LIMITED', 'Demasiados intentos. Espera unos minutos.');
}

export async function assertRateLimit(kind: RateLimitKind, ip: string): Promise<void> {
  const since = new Date(Date.now() - WINDOW_MS);
  const count = await prisma.rateLimitEvent.count({
    where: { kind, ip, createdAt: { gte: since } },
  });
  const limit = kind === 'register' ? REGISTER_IP_LIMIT : kind === 'adminLogin' ? ADMIN_LOGIN_IP_LIMIT : RECOVER_IP_LIMIT;
  if (count >= limit) throw limited();
}

export async function assertRecoveryCodeLimit(codeHash: string): Promise<void> {
  await assertKeyedLimit('recover', codeHash, RECOVER_CODE_LIMIT);
}

export async function assertAdminLoginNameLimit(usernameHash: string): Promise<void> {
  await assertKeyedLimit('adminLogin', usernameHash, ADMIN_LOGIN_NAME_LIMIT);
}

async function assertKeyedLimit(kind: RateLimitKind, codeHash: string, limit: number): Promise<void> {
  const since = new Date(Date.now() - WINDOW_MS);
  const count = await prisma.rateLimitEvent.count({
    where: { kind, codeHash, createdAt: { gte: since } },
  });
  if (count >= limit) throw limited();
}

export async function recordRateLimit(kind: RateLimitKind, ip: string, codeHash?: string): Promise<void> {
  await prisma.rateLimitEvent.create({
    data: { kind, ip, codeHash: codeHash ?? null },
  });
}

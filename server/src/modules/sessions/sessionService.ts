import { env } from '../../config/env.js';
import { prisma } from '../../plugins/prisma.js';
import { AppError } from '../../utils/errors.js';
import { generateSessionToken, hashRecoveryCode, hashSessionToken } from '../../utils/recoveryCode.js';
import { recordRateLimit } from './rateLimit.js';

const SESSION_DAYS = 30;

export const SESSION_COOKIE = 'qc_session';

export function sessionCookieOptions() {
  return {
    path: '/',
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: env.NODE_ENV === 'production',
    maxAge: 60 * 60 * 24 * SESSION_DAYS,
  };
}

export async function createBrowserSession(participantId: string): Promise<string> {
  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await prisma.browserSession.create({
    data: {
      participantId,
      tokenHash: hashSessionToken(token, env.COOKIE_SECRET),
      expiresAt,
    },
  });
  return token;
}

export async function participantIdFromToken(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  const row = await prisma.browserSession.findUnique({
    where: { tokenHash: hashSessionToken(token, env.COOKIE_SECRET) },
  });
  if (!row) return null;
  if (row.expiresAt.getTime() <= Date.now()) return null;
  return row.participantId;
}

export async function deleteBrowserSession(token: string | undefined): Promise<void> {
  if (!token) return;
  await prisma.browserSession.deleteMany({
    where: { tokenHash: hashSessionToken(token, env.COOKIE_SECRET) },
  });
}

export async function recoverParticipant(code: string, ip: string): Promise<string> {
  const hash = hashRecoveryCode(code, env.RECOVERY_CODE_PEPPER);
  const participant = await prisma.participant.findUnique({ where: { recoveryCodeHash: hash } });
  if (!participant) {
    await recordRateLimit('recover', ip, hash);
    throw new AppError(401, 'INVALID_CODE', 'El código no es válido.');
  }
  return participant.id;
}

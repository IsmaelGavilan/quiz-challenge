import type { AdminRole } from '@prisma/client';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { env } from '../../config/env.js';
import { prisma } from '../../plugins/prisma.js';
import { AppError } from '../../utils/errors.js';
import { hashSessionToken } from '../../utils/recoveryCode.js';

export const ADMIN_COOKIE = 'qc_admin';

const PERMISSIONS = {
  'admins.manage': ['SUPER_ADMIN'],
  'questions.manage': ['SUPER_ADMIN', 'ADMIN'],
  'departments.manage': ['SUPER_ADMIN', 'ADMIN'],
  'participants.read': ['SUPER_ADMIN', 'ADMIN'],
  'participants.correct': ['SUPER_ADMIN'],
  'participants.delete': ['SUPER_ADMIN'],
  'participants.reissueCode': ['SUPER_ADMIN'],
  'events.read': ['SUPER_ADMIN', 'ADMIN'],
  'events.configure': ['SUPER_ADMIN'],
  'events.transition': ['SUPER_ADMIN'],
  'audit.read': ['SUPER_ADMIN'],
  'results.read': ['SUPER_ADMIN', 'ADMIN'],
  'final.control': ['SUPER_ADMIN'],
} as const;

export type Permission = keyof typeof PERMISSIONS;

export type AdminActor = {
  id: string;
  username: string;
  role: AdminRole;
  sessionId: string;
};

export function assertPermission(actor: AdminActor, permission: Permission): void {
  const allowed = PERMISSIONS[permission] as readonly AdminRole[];
  if (!allowed.includes(actor.role)) {
    throw new AppError(403, 'FORBIDDEN', 'No tienes permiso para esta operación.');
  }
}

export function adminCookieOptions() {
  return {
    path: '/',
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: env.NODE_ENV === 'production',
    maxAge: 60 * 60 * env.ADMIN_SESSION_ABSOLUTE_HOURS,
  };
}

export async function requireAdmin(request: FastifyRequest): Promise<AdminActor> {
  const token = request.cookies[ADMIN_COOKIE];
  if (!token) throw new AppError(401, 'UNAUTHENTICATED', 'No hay sesión de administrador.');
  const now = new Date();
  const session = await prisma.adminSession.findUnique({
    where: { tokenHash: hashSessionToken(token, env.COOKIE_SECRET) },
    include: { adminUser: true },
  });
  if (!session || session.revokedAt || session.absoluteExpiresAt <= now || session.idleExpiresAt <= now) {
    if (session && !session.revokedAt) {
      await prisma.adminSession.update({ where: { id: session.id }, data: { revokedAt: now } });
    }
    throw new AppError(401, 'UNAUTHENTICATED', 'La sesión de administrador ha caducado.');
  }
  if (!session.adminUser.isActive) {
    await prisma.adminSession.updateMany({
      where: { adminUserId: session.adminUserId, revokedAt: null },
      data: { revokedAt: now },
    });
    throw new AppError(401, 'UNAUTHENTICATED', 'La sesión de administrador ha caducado.');
  }
  const idleExpiresAt = new Date(now.getTime() + env.ADMIN_SESSION_IDLE_MINUTES * 60 * 1000);
  await prisma.adminSession.update({
    where: { id: session.id },
    data: { lastSeenAt: now, idleExpiresAt },
  });
  return {
    id: session.adminUser.id,
    username: session.adminUser.username,
    role: session.adminUser.role,
    sessionId: session.id,
  };
}

export function setAdminCookie(reply: FastifyReply, token: string): void {
  reply.setCookie(ADMIN_COOKIE, token, adminCookieOptions());
}

export function clearAdminCookie(reply: FastifyReply): void {
  reply.clearCookie(ADMIN_COOKIE, { path: '/' });
}

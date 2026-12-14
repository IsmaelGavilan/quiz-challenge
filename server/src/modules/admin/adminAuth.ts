import { randomBytes } from 'node:crypto';
import { env } from '../../config/env.js';
import { prisma } from '../../plugins/prisma.js';
import { AppError } from '../../utils/errors.js';
import { generateSessionToken, hashRecoveryCode, hashSessionToken } from '../../utils/recoveryCode.js';
import {
  assertAdminLoginNameLimit,
  assertRateLimit,
  recordRateLimit,
} from '../sessions/rateLimit.js';
import { writeAudit } from './audit.js';
import {
  assertPasswordPolicy,
  hashPassword,
  isValidUsername,
  normalizeUsername,
  paddingPasswordHash,
  verifyPassword,
} from './passwords.js';

const INVALID = new AppError(401, 'INVALID_CREDENTIALS', 'Usuario o contraseña incorrectos.');

export async function loginAdmin(username: string, password: string, ip: string): Promise<{ token: string; profile: AdminProfile }> {
  await assertRateLimit('adminLogin', ip);
  const normalized = normalizeUsername(username);
  const nameHash = hashRecoveryCode(normalized || 'blank', env.RECOVERY_CODE_PEPPER);
  await assertAdminLoginNameLimit(nameHash);
  const user = isValidUsername(username)
    ? await prisma.adminUser.findUnique({ where: { usernameNormalized: normalized } })
    : null;
  const passwordOk = await verifyPassword(password, user?.passwordHash ?? (await paddingPasswordHash()));
  if (!user || !passwordOk || !user.isActive || user.mfaEnabled) {
    await recordRateLimit('adminLogin', ip, nameHash);
    await writeAudit(prisma, {
      adminUserId: user?.id ?? null,
      action: 'LOGIN_FAILED',
      entityType: 'AdminUser',
      entityId: user?.id ?? null,
      ip,
      metadata: { username: normalized || null },
    });
    throw INVALID;
  }

  const token = await prisma.$transaction(async (tx) => {
    const now = new Date();
    await tx.adminSession.updateMany({
      where: { adminUserId: user.id, revokedAt: null },
      data: { revokedAt: now },
    });
    await tx.adminUser.update({ where: { id: user.id }, data: { lastLoginAt: now } });
    const issued = generateSessionToken();
    await tx.adminSession.create({
      data: {
        adminUserId: user.id,
        tokenHash: hashSessionToken(issued, env.COOKIE_SECRET),
        absoluteExpiresAt: new Date(now.getTime() + env.ADMIN_SESSION_ABSOLUTE_HOURS * 60 * 60 * 1000),
        idleExpiresAt: new Date(now.getTime() + env.ADMIN_SESSION_IDLE_MINUTES * 60 * 1000),
        lastSeenAt: now,
      },
    });
    await writeAudit(tx, {
      adminUserId: user.id,
      action: 'LOGIN',
      entityType: 'AdminUser',
      entityId: user.id,
      ip,
    });
    return issued;
  });

  return { token, profile: toProfile(user) };
}

export async function logoutAdmin(token: string | undefined, ip: string): Promise<void> {
  if (!token) return;
  const session = await prisma.adminSession.findUnique({
    where: { tokenHash: hashSessionToken(token, env.COOKIE_SECRET) },
  });
  if (!session || session.revokedAt) return;
  await prisma.$transaction(async (tx) => {
    await tx.adminSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
    await writeAudit(tx, {
      adminUserId: session.adminUserId,
      action: 'LOGOUT',
      entityType: 'AdminSession',
      entityId: session.id,
      ip,
    });
  });
}

export async function changeAdminPassword(
  adminUserId: string,
  currentPassword: string,
  newPassword: string,
  ip: string,
): Promise<string> {
  assertPasswordPolicy(newPassword);
  const user = await prisma.adminUser.findUniqueOrThrow({ where: { id: adminUserId } });
  const matches = await verifyPassword(currentPassword, user.passwordHash);
  if (!matches) throw new AppError(401, 'INVALID_CREDENTIALS', 'Usuario o contraseña incorrectos.');
  const passwordHash = await hashPassword(newPassword);
  return prisma.$transaction(async (tx) => {
    const now = new Date();
    await tx.adminUser.update({ where: { id: user.id }, data: { passwordHash } });
    await tx.adminSession.updateMany({
      where: { adminUserId: user.id, revokedAt: null },
      data: { revokedAt: now },
    });
    const issued = generateSessionToken();
    await tx.adminSession.create({
      data: {
        adminUserId: user.id,
        tokenHash: hashSessionToken(issued, env.COOKIE_SECRET),
        absoluteExpiresAt: new Date(now.getTime() + env.ADMIN_SESSION_ABSOLUTE_HOURS * 60 * 60 * 1000),
        idleExpiresAt: new Date(now.getTime() + env.ADMIN_SESSION_IDLE_MINUTES * 60 * 1000),
        lastSeenAt: now,
      },
    });
    await writeAudit(tx, {
      adminUserId: user.id,
      action: 'PASSWORD_CHANGED',
      entityType: 'AdminUser',
      entityId: user.id,
      ip,
    });
    return issued;
  });
}

export async function activateAdmin(token: string, password: string, ip: string): Promise<void> {
  assertPasswordPolicy(password);
  const invitation = await prisma.adminInvitation.findUnique({
    where: { tokenHash: hashSessionToken(token, env.COOKIE_SECRET) },
    include: { adminUser: true },
  });
  if (!invitation || invitation.usedAt || invitation.expiresAt <= new Date()) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'La invitación no es válida.');
  }
  const passwordHash = await hashPassword(password);
  await prisma.$transaction(async (tx) => {
    const now = new Date();
    await tx.adminUser.update({ where: { id: invitation.adminUserId }, data: { passwordHash, isActive: true } });
    await tx.adminInvitation.update({ where: { id: invitation.id }, data: { usedAt: now } });
    await tx.adminSession.updateMany({
      where: { adminUserId: invitation.adminUserId, revokedAt: null },
      data: { revokedAt: now },
    });
    await writeAudit(tx, {
      adminUserId: invitation.adminUserId,
      action: 'ACCOUNT_ACTIVATED',
      entityType: 'AdminUser',
      entityId: invitation.adminUserId,
      ip,
    });
  });
}

export async function createInvitation(adminUserId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await prisma.adminInvitation.create({
    data: {
      adminUserId,
      tokenHash: hashSessionToken(token, env.COOKIE_SECRET),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });
  return token;
}

export type AdminProfile = {
  id: string;
  username: string;
  role: 'SUPER_ADMIN' | 'ADMIN';
  isActive: boolean;
  lastLoginAt: string | null;
  mfaEnabled: boolean;
};

export function toProfile(user: {
  id: string;
  username: string;
  role: 'SUPER_ADMIN' | 'ADMIN';
  isActive: boolean;
  lastLoginAt: Date | null;
  mfaEnabled: boolean;
}): AdminProfile {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    mfaEnabled: user.mfaEnabled,
  };
}

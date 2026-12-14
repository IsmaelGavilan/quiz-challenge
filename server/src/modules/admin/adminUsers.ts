import { randomBytes } from 'node:crypto';
import type { AdminRole } from '@prisma/client';
import { env } from '../../config/env.js';
import { prisma } from '../../plugins/prisma.js';
import { AppError, isUniqueViolation } from '../../utils/errors.js';
import { hashSessionToken } from '../../utils/recoveryCode.js';
import { writeAudit } from './audit.js';
import { toProfile, type AdminProfile } from './adminAuth.js';
import { hashPassword, isValidUsername, normalizeUsername } from './passwords.js';

export async function listAdmins(): Promise<AdminProfile[]> {
  const users = await prisma.adminUser.findMany({ orderBy: { username: 'asc' } });
  return users.map(toProfile);
}

export async function createAdmin(input: {
  actorId: string;
  username: string;
  role: AdminRole;
  ip: string;
}): Promise<{ user: AdminProfile; activationToken: string }> {
  if (!isValidUsername(input.username)) {
    throw new AppError(400, 'VALIDATION', 'El usuario no es válido.', { username: 'invalid' });
  }
  const passwordHash = await hashPassword(randomBytes(32).toString('base64url'));
  const activationToken = randomBytes(32).toString('base64url');
  try {
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.adminUser.create({
        data: {
          username: input.username.trim(),
          usernameNormalized: normalizeUsername(input.username),
          passwordHash,
          role: input.role,
          isActive: true,
        },
      });
      await tx.adminInvitation.create({
        data: {
          adminUserId: created.id,
          tokenHash: hashSessionToken(activationToken, env.COOKIE_SECRET),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });
      await writeAudit(tx, {
        adminUserId: input.actorId,
        action: 'ADMIN_CREATED',
        entityType: 'AdminUser',
        entityId: created.id,
        ip: input.ip,
        metadata: { role: input.role, username: created.usernameNormalized },
      });
      return created;
    });
    return { user: toProfile(user), activationToken };
  } catch (error) {
    if (isUniqueViolation(error)) throw new AppError(409, 'USERNAME_TAKEN', 'Ese usuario ya existe.');
    throw error;
  }
}

export async function updateAdmin(input: {
  actorId: string;
  actorRole: AdminRole;
  userId: string;
  role?: AdminRole;
  isActive?: boolean;
  ip: string;
}): Promise<AdminProfile> {
  const target = await prisma.adminUser.findUnique({ where: { id: input.userId } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'No existe ese administrador.');
  if (input.role && input.userId === input.actorId) {
    throw new AppError(403, 'FORBIDDEN', 'No puedes cambiar tu propio rol.');
  }
  if (input.role && input.role !== target.role && input.actorRole !== 'SUPER_ADMIN') {
    throw new AppError(403, 'FORBIDDEN', 'No tienes permiso para esta operación.');
  }
  const becomesInactive = input.isActive === false && target.isActive;
  const losesSuper = target.role === 'SUPER_ADMIN' && target.isActive && (input.role === 'ADMIN' || becomesInactive);

  return prisma.$transaction(async (tx) => {
    if (losesSuper) {
      const remaining = await tx.adminUser.count({
        where: { role: 'SUPER_ADMIN', isActive: true, id: { not: target.id } },
      });
      if (remaining === 0) {
        throw new AppError(409, 'LAST_SUPER_ADMIN', 'Debe quedar al menos un superadministrador activo.');
      }
    }
    const user = await tx.adminUser.update({
      where: { id: target.id },
      data: {
        ...(input.role ? { role: input.role } : {}),
        ...(input.isActive === undefined ? {} : { isActive: input.isActive }),
      },
    });
    if (user.isActive === false || (input.role && input.role !== target.role)) {
      await tx.adminSession.updateMany({
        where: { adminUserId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    await writeAudit(tx, {
      adminUserId: input.actorId,
      action: input.role && input.role !== target.role ? 'ROLE_CHANGED' : user.isActive ? 'ADMIN_REACTIVATED' : 'ADMIN_DEACTIVATED',
      entityType: 'AdminUser',
      entityId: user.id,
      ip: input.ip,
      metadata: { role: user.role, isActive: user.isActive },
    });
    return toProfile(user);
  });
}

export async function deactivateAdmin(actorId: string, userId: string, ip: string): Promise<AdminProfile> {
  return updateAdmin({ actorId, actorRole: 'SUPER_ADMIN', userId, isActive: false, ip });
}

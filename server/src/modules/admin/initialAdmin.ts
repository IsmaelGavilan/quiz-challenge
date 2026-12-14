import { prisma } from '../../plugins/prisma.js';
import { AppError } from '../../utils/errors.js';
import { assertPasswordPolicy, hashPassword, isValidUsername, normalizeUsername } from './passwords.js';

export async function createInitialSuperAdmin(username: string, password: string): Promise<{ username: string }> {
  const trimmed = username.trim();
  if (!isValidUsername(trimmed)) {
    throw new AppError(400, 'VALIDATION', 'El usuario no es válido.');
  }
  assertPasswordPolicy(password);
  const passwordHash = await hashPassword(password);
  const normalized = normalizeUsername(trimmed);
  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.adminUser.count({ where: { role: 'SUPER_ADMIN' } });
      if (existing > 0) {
        throw new AppError(409, 'SUPER_ADMIN_EXISTS', 'Ya existe un superadministrador.');
      }
      await tx.adminUser.create({
        data: {
          username: trimmed,
          usernameNormalized: normalized,
          passwordHash,
          role: 'SUPER_ADMIN',
          isActive: true,
        },
      });
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw error;
  }
  return { username: normalized };
}

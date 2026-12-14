import { Algorithm, hash, verify } from '@node-rs/argon2';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/errors.js';

const options = {
  algorithm: Algorithm.Argon2id,
  memoryCost: env.ARGON2_MEMORY_KIB,
  timeCost: env.ARGON2_TIME,
  parallelism: env.ARGON2_PARALLELISM,
};

let paddingHash: string | null = null;

export async function hashPassword(password: string): Promise<string> {
  return hash(password, options);
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password, options);
  } catch {
    return false;
  }
}

export async function paddingPasswordHash(): Promise<string> {
  if (!paddingHash) paddingHash = await hashPassword('padding-password-not-used-for-login');
  return paddingHash;
}

export function assertPasswordPolicy(password: string): void {
  if (password.length < 12 || password.length > 200) {
    throw new AppError(400, 'VALIDATION', 'La contraseña debe tener entre 12 y 200 caracteres.', {
      password: 'policy',
    });
  }
}

export function normalizeUsername(value: string): string {
  return value.trim().toLocaleLowerCase('es');
}

export function isValidUsername(value: string): boolean {
  return /^[\p{L}\p{N}][\p{L}\p{N}_.-]{2,31}$/u.test(value.trim());
}

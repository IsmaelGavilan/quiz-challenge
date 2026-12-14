import { createHmac, randomBytes, randomInt } from 'node:crypto';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRecoveryCode(): string {
  const part = () =>
    Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return `QZ-${part()}-${part()}-${part()}`;
}

export function canonicalRecoveryCode(raw: string): string {
  const compact = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (compact.startsWith('QZ') && compact.length === 14) {
    const body = compact.slice(2);
    return `QZ-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
  }
  return raw.trim().toUpperCase();
}

export function hashRecoveryCode(code: string, pepper: string): string {
  return createHmac('sha256', pepper).update(canonicalRecoveryCode(code)).digest('hex');
}

export function hashSessionToken(token: string, secret: string): string {
  return createHmac('sha256', secret).update(token).digest('hex');
}

export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

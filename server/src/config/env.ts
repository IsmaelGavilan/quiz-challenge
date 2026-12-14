import { config } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const serverRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const repoRoot = resolve(serverRoot, '..');

const managedKeys = [
  'NODE_ENV',
  'PORT',
  'DATABASE_URL',
  'CLIENT_ORIGIN',
  'COOKIE_SECRET',
  'RECOVERY_CODE_PEPPER',
  'TRUSTED_PROXIES',
  'ARGON2_MEMORY_KIB',
  'ARGON2_TIME',
  'ARGON2_PARALLELISM',
  'ADMIN_SESSION_IDLE_MINUTES',
  'ADMIN_SESSION_ABSOLUTE_HOURS',
] as const;

if (process.env.NODE_ENV !== 'test') {
  const preset = new Map<string, string>();
  for (const key of managedKeys) {
    const value = process.env[key];
    if (value !== undefined) preset.set(key, value);
  }
  config({ path: resolve(repoRoot, '.env') });
  config({ path: resolve(serverRoot, '.env'), override: true });
  for (const [key, value] of preset) process.env[key] = value;
}

export function parseTrustedProxies(value: string): false | string {
  const raw = value.trim();
  if (raw === '' || /^(false|off|no)$/i.test(raw)) return false;
  if (/^(true|\*|all)$/i.test(raw)) {
    throw new Error('TRUSTED_PROXIES no admite true, * ni all. Indica las IP o CIDR del proxy.');
  }
  const parts = raw.split(',').map((part) => part.trim()).filter((part) => part.length > 0);
  if (parts.length === 0) return false;
  for (const part of parts) {
    if (part === '0.0.0.0/0' || part === '::/0') {
      throw new Error('TRUSTED_PROXIES no puede confiar en todas las direcciones.');
    }
    if (!/^[0-9a-fA-F.:]+(?:\/\d{1,3})?$/.test(part)) {
      throw new Error(`Proxy no reconocido: ${part}`);
    }
  }
  return parts.join(',');
}

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z.string().min(1),
  CLIENT_ORIGIN: z.string().url().default('http://localhost:5173'),
  COOKIE_SECRET: z.string().min(16),
  RECOVERY_CODE_PEPPER: z.string().min(16),
  TRUSTED_PROXIES: z
    .string()
    .default('')
    .transform((value, context) => {
      try {
        return parseTrustedProxies(value);
      } catch (error) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: error instanceof Error ? error.message : 'TRUSTED_PROXIES no es válido.',
        });
        return z.NEVER;
      }
    }),
  ARGON2_MEMORY_KIB: z.coerce.number().int().min(8192).max(1048576).default(19456),
  ARGON2_TIME: z.coerce.number().int().min(2).max(10).default(2),
  ARGON2_PARALLELISM: z.coerce.number().int().min(1).max(4).default(1),
  ADMIN_SESSION_IDLE_MINUTES: z.coerce.number().int().min(5).max(720).default(30),
  ADMIN_SESSION_ABSOLUTE_HOURS: z.coerce.number().int().min(1).max(72).default(12),
});

export const env = schema.parse(process.env);
export const serverDirectory = serverRoot;

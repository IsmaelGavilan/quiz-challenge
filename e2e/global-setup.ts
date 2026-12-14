import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { e2eDatabaseUrl } from './env';

const serverRoot = resolve(process.cwd(), 'server');
const require = createRequire(resolve(serverRoot, 'package.json'));
const pg = require('pg') as typeof import('pg');
const { Algorithm, hash } = require('@node-rs/argon2') as typeof import('@node-rs/argon2');

export default async function globalSetup(): Promise<void> {
  const admin = new pg.Client({ connectionString: 'postgresql://quiz:quiz@localhost:5432/quiz_challenge' });
  await admin.connect();
  const exists = await admin.query(`SELECT 1 FROM pg_database WHERE datname = 'quiz_challenge_e2e'`);
  if (exists.rowCount === 0) await admin.query('CREATE DATABASE quiz_challenge_e2e');
  await admin.end();

  const env = { ...process.env, DATABASE_URL: e2eDatabaseUrl, NODE_ENV: 'test' };
  execSync('npx prisma migrate deploy', { cwd: serverRoot, env, stdio: 'inherit' });
  execSync('npx tsx prisma/seed.ts', { cwd: serverRoot, env, stdio: 'inherit' });

  const password = `E2e-${randomBytes(18).toString('base64url')}`;
  const passwordHash = await hash(password, {
    algorithm: Algorithm.Argon2id,
    memoryCost: 8192,
    timeCost: 2,
    parallelism: 1,
  });
  const database = new pg.Client({ connectionString: e2eDatabaseUrl });
  await database.connect();
  await database.query(`UPDATE "Event" SET status = 'QUALIFYING_ACTIVE' WHERE id = 'event-demo-2026'`);
  await database.query(
    `INSERT INTO "AdminUser" (id, username, "usernameNormalized", "passwordHash", role, "isActive", "mfaEnabled", "createdAt", "updatedAt")
     VALUES ('admin-e2e', 'e2e-admin', 'e2e-admin', $1, 'SUPER_ADMIN', true, false, now(), now())
     ON CONFLICT ("usernameNormalized") DO UPDATE
       SET "passwordHash" = EXCLUDED."passwordHash", "isActive" = true, role = 'SUPER_ADMIN', "updatedAt" = now()`,
    [passwordHash],
  );
  await database.query(`DELETE FROM "AdminSession" WHERE "adminUserId" = 'admin-e2e'`);
  await database.end();
  writeFileSync(resolve(process.cwd(), 'e2e', '.runtime-admin.json'), JSON.stringify({ username: 'e2e-admin', password }), { mode: 0o600 });
}

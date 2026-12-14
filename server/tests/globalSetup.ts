import { execSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const serverRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const adminUrl = 'postgresql://quiz:quiz@localhost:5432/quiz_challenge';
const testUrl = 'postgresql://quiz:quiz@localhost:5432/quiz_challenge_test';

export default async function globalSetup(): Promise<void> {
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  const exists = await admin.query(`SELECT 1 FROM pg_database WHERE datname = 'quiz_challenge_test'`);
  if (exists.rowCount === 0) await admin.query('CREATE DATABASE quiz_challenge_test');
  await admin.end();

  const env = { ...process.env, DATABASE_URL: testUrl, NODE_ENV: 'test' };
  execSync('npx prisma migrate deploy', { cwd: serverRoot, env, stdio: 'inherit' });
  execSync('npx tsx prisma/seed.ts', { cwd: serverRoot, env, stdio: 'inherit' });
}

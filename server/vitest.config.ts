import { defineConfig } from 'vitest/config';

const testDatabase = 'postgresql://quiz:quiz@localhost:5432/quiz_challenge_test';

export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['./tests/globalSetup.ts'],
    setupFiles: ['./tests/setup.ts'],
    fileParallelism: false,
    hookTimeout: 60000,
    testTimeout: 60000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: testDatabase,
      CLIENT_ORIGIN: 'http://localhost:5173',
      COOKIE_SECRET: 'test-cookie-secret-value',
      RECOVERY_CODE_PEPPER: 'test-recovery-pepper-value',
      TRUSTED_PROXIES: '',
      ARGON2_MEMORY_KIB: '8192',
      ARGON2_TIME: '2',
      ARGON2_PARALLELISM: '1',
    },
  },
});

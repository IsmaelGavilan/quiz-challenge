import { defineConfig, devices } from '@playwright/test';
import { e2eApiPort, e2eDatabaseUrl, e2eOrigin, e2eWebPort } from './e2e/env';

export default defineConfig({
  testDir: './e2e',
  timeout: 180_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: e2eOrigin,
    trace: 'off',
    video: 'off',
    screenshot: 'off',
  },
  webServer: [
    {
      command: 'npm run dev --prefix server',
      url: `http://127.0.0.1:${e2eApiPort}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        NODE_ENV: 'test',
        PORT: String(e2eApiPort),
        DATABASE_URL: e2eDatabaseUrl,
        CLIENT_ORIGIN: e2eOrigin,
        COOKIE_SECRET: 'e2e-cookie-secret-value',
        RECOVERY_CODE_PEPPER: 'e2e-recovery-pepper-value',
        TRUSTED_PROXIES: '',
        ARGON2_MEMORY_KIB: '8192',
        ARGON2_TIME: '2',
        ARGON2_PARALLELISM: '1',
      },
    },
    {
      command: `npx vite --port ${e2eWebPort} --strictPort --host 127.0.0.1`,
      url: e2eOrigin,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        VITE_API_PROXY: String(e2eApiPort),
      },
    },
  ],
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      testMatch: /(qualifying|ranking|final)\.spec\.ts/,
    },
    {
      name: 'admin',
      use: { ...devices['Desktop Chrome'] },
      testMatch: /admin\.spec\.ts/,
    },
    {
      name: 'cross-browser',
      use: { ...devices['Desktop Chrome'] },
      testMatch: /cross-browser\.spec\.ts/,
    },
  ],
});

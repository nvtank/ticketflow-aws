import { defineConfig } from '@playwright/test';
import base from './playwright.config';
const apiOrigin = process.env.TIXFLOW_E2E_API_ORIGIN ?? 'http://127.0.0.1:4000';
const webOrigin = process.env.TIXFLOW_E2E_WEB_ORIGIN ?? 'http://127.0.0.1:3000';

export default defineConfig({
  ...base,
  testMatch: 'auth.spec.ts',
  webServer: [
    {
      command: 'pnpm --filter @tixflow/api start',
      url: `${apiOrigin}/api/v1/health/live`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        NODE_ENV: 'test',
        NOTIFICATION_INTERVAL_MS: '0',
        EMAIL_PROVIDER: 'disabled',
        GOOGLE_CLIENT_ID: '',
        PAYMENT_PROVIDER: 'mock',
        TICKET_SIGNING_KEY: 'test-only-persistent-ticket-signing-key-for-isolated-database-2026',
        PAYMENT_RETURN_ORIGIN: webOrigin,
        PAYMENT_RECONCILE_INTERVAL_MS: '0',
        DATABASE_URL:
          process.env.TEST_DATABASE_URL ??
          'postgresql://tixflow_test:tixflow_test_only@127.0.0.1:55432/tixflow_test',
        REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:56379',
        API_PORT: new URL(apiOrigin).port || '4000',
        CORS_ORIGINS: `http://localhost:3000,http://127.0.0.1:3000,${webOrigin}`,
        JWT_SECRET: 'test-only-authentication-secret-for-browser-authentication-tests-2026',
      },
    },
    {
      command: `pnpm --filter @tixflow/web exec next start --hostname 127.0.0.1 --port ${Number(new URL(webOrigin).port || '3000')}`,
      url: webOrigin,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        NODE_ENV: 'production',
        API_INTERNAL_URL: apiOrigin,
        NEXT_BUILD_DIR: process.env.NEXT_BUILD_DIR ?? '.next',
      },
    },
  ],
});

import { defineConfig } from '@playwright/test';
import auth from './playwright.auth.config';
export default defineConfig({
  ...auth,
  testMatch: 'assistant.spec.ts',
  timeout: 90000,
  webServer: Array.isArray(auth.webServer)
    ? auth.webServer.map((server) => ({
        ...server,
        env: { ...server.env, OPENAI_API_KEY: '' },
      }))
    : auth.webServer,
});

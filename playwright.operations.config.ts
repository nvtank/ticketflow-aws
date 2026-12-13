import { defineConfig } from '@playwright/test';
import auth from './playwright.auth.config';
export default defineConfig({
  ...auth,
  testMatch: 'operations.spec.ts',
  timeout: 120000,
  use: {
    ...auth.use,
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        '--use-file-for-fake-video-capture=/tmp/tixflow-operations-camera.y4m',
      ],
    },
  },
});

import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: '.',
  use: {
    baseURL: 'http://127.0.0.1:6107',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH },
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 6107 --strictPort',
    cwd: new URL('../', import.meta.url).pathname,
    url: 'http://127.0.0.1:6107',
  },
})

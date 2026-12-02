import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './apps/storybook/tests',
  use: {
    baseURL: 'http://127.0.0.1:6106/neui/',
    reducedMotion: 'no-preference',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH },
  },
  webServer: {
    command: 'npx --no-install vite preview --base /neui/ --outDir apps/storybook/storybook-static --host 127.0.0.1 --port 6106 --strictPort',
    url: 'http://127.0.0.1:6106/neui/',
  },
})

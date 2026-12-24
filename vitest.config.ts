import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import { neuiLeaving } from './packages/leaving/vite.mjs'

export default defineConfig({
  plugins: [neuiLeaving({ styles: ['apps/storybook/stories/*.css'] })],
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: { '@neui-tools/leaving/presence': fileURLToPath(new URL('./packages/leaving/src/presence.ts', import.meta.url)) },
  },
  test: {
    environment: 'jsdom',
    include: ['packages/*/tests/*.test.{tsx,mjs}', 'packages/kit/src/**/*.test.{ts,tsx}', 'apps/storybook/stories/kit/**/*.test.tsx'],
    coverage: {
      provider: 'v8',
      include: ['packages/kit/src/**/!(*.test*).{ts,tsx}', 'packages/icons/*.js', 'packages/icons-iconify/index.js', 'packages/icon-transition-*/index.js', 'packages/focus-tracker/{index,options,vite}.js', 'packages/i18n/{lib/*.js,vite.js}', 'packages/leaving/{src/**/*.ts,*.mjs}', 'packages/landscape/{src/**/*.js,src/*.mjs,vite.mjs,react.js}'],
      reporter: ['text', 'html', 'lcov'],
      thresholds: { 'packages/leaving/**': { lines: 90, statements: 90, functions: 90, branches: 75 } },
    },
  },
})

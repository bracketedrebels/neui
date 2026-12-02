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
    include: ['packages/*/tests/*.test.{tsx,mjs}'],
    coverage: {
      provider: 'v8',
      include: ['packages/leaving/{src/**/*.ts,*.mjs}'],
      reporter: ['text', 'html', 'lcov'],
      thresholds: { lines: 90, statements: 90, functions: 90, branches: 75 },
    },
  },
})

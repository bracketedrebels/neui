import type { StorybookConfig } from '@storybook/react-vite'
import tailwindcss from '@tailwindcss/vite'
import { neuiLeaving } from '@neui-tools/leaving/vite'

import { neuiLandscape } from '@neui-tools/landscape/vite'

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../stories/**/*.mdx', '../stories/**/*.stories.tsx'],
  addons: ['@storybook/addon-docs'],
  viteFinal: async config => ({
    ...config,
    base: './',
    plugins: [...(config.plugins ?? []), tailwindcss(), neuiLeaving(), neuiLandscape({
      canvasSelector: '#landscape-demo-canvas', glyphs: { chevron: 'M0 0 L12 8 L0 16 L3 8 Z' },
    })],
  }),
}
export default config

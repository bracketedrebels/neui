import { neuiFocusTracker } from '@neui-tools/focus-tracker/vite'
import neuiI18n from '@neui-tools/i18n/vite'
import type { StorybookConfig } from '@storybook/react-vite'
import tailwindcss from '@tailwindcss/vite'
import remarkGfm from 'remark-gfm'
import { neuiLeaving } from '@neui-tools/leaving/vite'

import { neuiLandscape } from '@neui-tools/landscape/vite'

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../stories/**/*.mdx', '../stories/**/*.stories.tsx'],
  addons: [
    {
      name: '@storybook/addon-docs',
      options: { mdxPluginOptions: { mdxCompileOptions: { remarkPlugins: [remarkGfm] } } },
    },
  ],
  viteFinal: async config => ({
    ...config,
    base: './',
    plugins: [...(config.plugins ?? []), neuiI18n(), neuiFocusTracker(), tailwindcss(), neuiLeaving(), neuiLandscape({
      canvasSelector: '#landscape-demo-canvas', glyphs: { chevron: 'M0 0 L12 8 L0 16 L3 8 Z' },
    })],
  }),
}
export default config

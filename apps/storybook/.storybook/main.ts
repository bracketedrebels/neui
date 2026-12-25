import { previewIcons } from './icons'
import { neuiFocusTracker } from '@neui-tools/focus-tracker/vite'
import neuiI18n from '@neui-tools/i18n/vite'
import type { StorybookConfig } from '@storybook/react-vite'
import tailwindcss from '@tailwindcss/vite'
import remarkGfm from 'remark-gfm'
import { neuiLeaving } from '@neui-tools/leaving/vite'

import { gap, stickyGeometry, neuiLandscape } from '@neui-tools/landscape/vite'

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
    // Linked CommonJS workspaces live outside node_modules after Vite resolves symlinks.
    optimizeDeps: { ...config.optimizeDeps, include: [...(config.optimizeDeps?.include ?? []), '@neui-tools/json-schema'] },
    build: {
      ...config.build,
      commonjsOptions: {
        ...config.build?.commonjsOptions,
        include: [/node_modules/, /packages[\\/]json-schema[\\/]dist/],
      },
    },
    plugins: [...(config.plugins ?? []), neuiI18n(), neuiFocusTracker(), previewIcons(), tailwindcss(), neuiLeaving(), neuiLandscape({
      auto: false,
      stylesheet: 'neui-landscape.generated.css',
      plugins: [gap(), gap('gap-2'), gap('gap-3'), stickyGeometry()],
    })],
  }),
}
export default config

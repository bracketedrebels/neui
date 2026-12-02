import type { StorybookConfig } from '@storybook/react-vite'
import tailwindcss from '@tailwindcss/vite'
import { neuiLeaving } from '@neui-tools/leaving/vite'

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../stories/**/*.mdx', '../stories/**/*.stories.tsx'],
  addons: ['@storybook/addon-docs'],
  viteFinal: async config => ({
    ...config,
    base: './',
    plugins: [...(config.plugins ?? []), tailwindcss(), neuiLeaving()],
  }),
}
export default config

import type { Preview } from '@storybook/react-vite'
import { GuideLayout } from './GuideLayout'
import '../stories/guide.css'
import 'virtual:neui-focus-tracker/client'
import 'virtual:neui-landscape/client'

const preview: Preview = {
  parameters: {
    layout: 'centered',
    docs: { container: GuideLayout, source: { dark: true } },
    options: { storySort: { order: ['Utilities', ['Leaving', ['Docs', 'Fade', 'Disclosure', 'Keyed list']]] } },
  },
}
export default preview

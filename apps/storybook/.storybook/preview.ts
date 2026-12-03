import type { Preview } from '@storybook/react-vite'
import '../stories/guide.css'
import 'virtual:neui-landscape/client'

const preview: Preview = {
  parameters: {
    layout: 'centered',
    options: { storySort: { order: ['Utilities', ['Leaving', ['Docs', 'Fade', 'Disclosure', 'Keyed list']]] } },
  },
}
export default preview

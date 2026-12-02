import type { Preview } from '@storybook/react-vite'
import '../stories/guide.css'

const preview: Preview = {
  parameters: {
    layout: 'centered',
    options: { storySort: { order: ['Utilities', ['Leaving', ['Docs', 'Fade', 'Disclosure', 'Keyed list']]] } },
  },
}
export default preview

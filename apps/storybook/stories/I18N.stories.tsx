import type { Meta, StoryObj } from '@storybook/react-vite'
import { MessageExample } from './i18n/MessageExample'

const meta = { title: 'Utilities/I18N', component: MessageExample } satisfies Meta<typeof MessageExample>
export default meta
export const FileCount: StoryObj<typeof meta> = {}

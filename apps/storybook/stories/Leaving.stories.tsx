import type { Meta, StoryObj } from '@storybook/react-vite'
import { DisclosureExample, FadeExample, KeyedListExample } from './Examples'

const meta = { title: 'Utilities/Leaving', component: FadeExample } satisfies Meta<typeof FadeExample>
export default meta
type Story = StoryObj<typeof meta>

export const Fade: Story = { render: () => <FadeExample /> }
export const Disclosure: Story = { render: () => <DisclosureExample /> }
export const KeyedList: Story = { name: 'Keyed list', render: () => <KeyedListExample /> }

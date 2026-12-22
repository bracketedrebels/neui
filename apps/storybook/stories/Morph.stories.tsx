import type { Meta, StoryObj } from '@storybook/react-vite'
import { TicketPicker } from './MorphExample'

const meta = { title: 'Utilities/Morph', component: TicketPicker } satisfies Meta<typeof TicketPicker>
export default meta

/** Change the quantity and try to exceed a schema boundary. */
export const Tickets: StoryObj<typeof meta> = {}

import type { Meta, StoryObj } from '@storybook/react-vite'
import { InvoiceRecipient } from './MorphBranchExample'
import { TicketPicker } from './MorphExample'

const meta = { title: 'Utilities/Morph', component: TicketPicker } satisfies Meta<typeof TicketPicker>
export default meta

/** Change the quantity and try to exceed a schema boundary. */
export const Tickets: StoryObj<typeof meta> = {}

/** Keep the two invoice recipients independent across switches. */
export const Branches: StoryObj<typeof meta> = { render: () => <InvoiceRecipient /> }

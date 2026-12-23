import type { Meta, StoryObj } from '@storybook/react-vite'
import { Digest } from './kit/Digest'

/** One shared scroll context exercises all the controlled fields. */
export default { title: 'Utilities/Kit', component: Digest, parameters: { layout: 'fullscreen' } } satisfies Meta<typeof Digest>

/** Notification preferences with a virtual catalogue and reversible actions. */
export const Form: StoryObj<typeof Digest> = {}

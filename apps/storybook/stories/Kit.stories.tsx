import type { Meta, StoryObj } from '@storybook/react-vite'
import { Bare, Digest, StickyProjects } from './kit/Digest'

/** One shared scroll context exercises all the controlled fields. */
export default { title: 'Utilities/Kit', component: Digest, parameters: { layout: 'fullscreen' } } satisfies Meta<typeof Digest>

/** Notification preferences with a virtual catalogue and reversible actions. */
export const Form: StoryObj<typeof Digest> = {}

/** The same catalogue with a class on the section and no header or footer nodes. */
export const Frame: StoryObj<typeof Bare> = { render: () => <Bare /> }

/** Compare a single fixed material layer with sticky header and footer supports. */
export const Sticky: StoryObj<typeof StickyProjects> = { render: () => <StickyProjects /> }

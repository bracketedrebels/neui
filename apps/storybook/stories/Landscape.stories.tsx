import type { Meta, StoryObj } from '@storybook/react-vite'
import { LandscapeExample } from './landscape/LandscapeExample'
import { scenes, type Example } from './landscape/scenes'

export default {
  title: 'Utilities/Landscape',
  component: LandscapeExample,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof LandscapeExample>
const demo = (example: Example): StoryObj<typeof LandscapeExample> => ({
  name: scenes[example].title,
  args: { example },
})
export const Ink = demo('ink')
export const Support = demo('support')
export const Bevel = demo('bevel')
export const Sun = demo('sun')
export const Ends = demo('ends')
export const Gaps = demo('gaps')
export const Offset = demo('offset')
export const Travel = demo('travel')
export const Sides = demo('sides')
export const Duet = demo('duet')
export const Reflection = demo('reflection')
export const Merge = demo('merge')

import type { Meta, StoryObj } from '@storybook/react-vite'
import { LandscapeExample } from './landscape/LandscapeExample'
import { ScrollStressScene } from './landscape/ScrollStressScene'
import { examples } from './landscape/scenes'
import type { Example } from './landscape/scenes'

const meta = {
  title: 'Utilities/Landscape',
  component: LandscapeExample,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof LandscapeExample>
export default meta
function example(key: Example): StoryObj<typeof meta> {
  return { name: examples[key][0], args: { example: key } }
}

export const Circle = example('circle')
export const Squircle = example('squircle')
export const Glyph = example('glyph')
export const Contour = example('contour')
export const Nested = example('nested')
export const Overlap = example('overlap')
export const Support = example('support')
export const Bevel = example('bevel')
export const Point = example('point')
export const Arc = example('arc')
export const TwoPoints = example('twoPoints')
export const TwoArcs = example('twoArcs')
export const Global = example('global')
export const Shadows = example('shadows')
export const Playground = example('playground')

export const ScrollStress = { name: 'Scroll stress · 256 figures', render: () => <ScrollStressScene /> }

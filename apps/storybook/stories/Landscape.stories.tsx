import { Attachment } from './landscape/Attachment'
import { Pipeline } from './landscape/Pipeline'
import { Benchmark } from './landscape/Benchmark'
import { GapDemo } from './landscape/GapDemo'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { LandscapeExample, LandscapeShowcase } from './landscape/LandscapeExample'
import { scenes } from './landscape/scenes'
import type { Example } from './landscape/scenes'

/** Landscape guide and examples. */
export default {
  title: 'Utilities/Landscape',
  component: LandscapeExample,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof LandscapeExample>
/** Ink scene. */
export const Ink = { name: 'Writing with light', render: () => <LandscapeShowcase /> }
/** Support scene. */
export const Support = demo('support')
/** Bevel scene. */
export const Bevel = demo('bevel')
/** Sun scene. */
export const Sun = demo('sun')
/** Ends scene. */
export const Ends = demo('ends')
/** Gaps scene. */
export const Gaps = demo('gaps')
/** Arc-length gap controls and concurrent path benchmark. */
export const GapMotion = { name: 'Moving gap', render: () => <GapDemo /> }
/** Offset scene. */
export const Offset = demo('offset')
/** Travel scene. */
export const Travel = demo('travel')
/** Sides scene. */
export const Sides = demo('sides')
/** Duet scene. */
export const Duet = demo('duet')
/** Reflection scene. */
export const Reflection = demo('reflection')
/** Merge scene. */
export const Merge = demo('merge')

/** Isolated moving and deforming contours with two orbiting lamps each. */
export const MotionBenchmark = { name: 'Motion benchmark', render: () => <Benchmark /> }

/** Inspect the five frame phases and solver cache. */
export const FramePipeline = { name: 'Frame pipeline', render: () => <Pipeline /> }

/** Compare the sticky geometry plugin with world, viewport and mixed attachment. */
export const StickyGeometry = {
  name: 'Sticky geometry and reference frames',
  parameters: { layout: 'fullscreen' },
  render: () => <Attachment />,
}

function demo(example: Example): StoryObj<typeof LandscapeExample> {
  return {
    name: scenes[example].title,
    args: { example },
  }
}

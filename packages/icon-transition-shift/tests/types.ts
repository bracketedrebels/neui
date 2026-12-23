import { shift } from '../index.js'
declare const ctx: CanvasRenderingContext2D
shift({ ctx, from: () => {}, to: () => {}, progress: 0.5 })
// @ts-expect-error Progress must be numeric.
shift({ ctx, from: () => {}, to: () => {}, progress: '50%' })

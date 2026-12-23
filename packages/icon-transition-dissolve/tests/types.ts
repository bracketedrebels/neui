import { dissolve } from '../index.js'
declare const ctx: CanvasRenderingContext2D
dissolve({ ctx, from: () => {}, to: () => {}, progress: 0.5 })
// @ts-expect-error Progress must be numeric.
dissolve({ ctx, from: () => {}, to: () => {}, progress: '50%' })

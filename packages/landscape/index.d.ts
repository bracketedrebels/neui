import type { MonoTypeOperatorFunction } from 'rxjs'

/** Diagnostics for a submitted scene frame. */
export interface Frame {
  renderer: 'WebGPU' | 'WebGL 2' | 'CPU'
  boxes: number
  ms: number
  reused: boolean
}

/** Stable identity shared by every phase of one attempt, including across worker waits. */
export interface FrameContext {
  readonly canvas: HTMLCanvasElement
  readonly bounds: DOMRectReadOnly
  /** Start time in performance.now() milliseconds. */
  readonly start: number
}

/** Viewport coordinates in CSS pixels mapped to the upper left of the drawing buffer. */
export interface FrameOrigin {
  readonly left: number
  readonly top: number
}

/** A measured contour before exclusions. Keep element identity and order. */
export interface MeasuredSupport {
  readonly element: Element
  readonly length: number
  readonly elevation: number
  /** Normalized [start, end] intervals on the original arc, including CSS cuts. */
  readonly gaps: readonly (readonly [number, number])[]
}

/** One scene of measured supports. Replace elevation or gaps before solving. */
export interface MeasuredFrame {
  readonly frame: FrameContext
  readonly supports: readonly MeasuredSupport[]
}

/** A solved tile in grid coordinates. Height samples are private to this frame, in row-major order. */
export interface HeightField {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly heights: Float32Array
}

/** CPU solution before lighting, including a fresh working copy on cache hits. */
export interface SolvedFrame {
  readonly frame: FrameContext
  readonly reused: boolean
  /** CSS pixels per grid cell. */
  readonly step: number
  readonly fields: readonly HeightField[]
}

/** Submitted frame and the origin used to measure it. GPU execution may still be pending. */
export interface RenderedFrame extends Frame {
  readonly frame: FrameContext
  readonly origin: FrameOrigin
}

/** Hooks run in registration order. Each middle operator receives a single-frame stream. */
export interface LandscapePlugin {
  /** Synchronously keep or replace the current origin before geometry sampling. */
  beforeMeasure?: (frame: FrameContext, origin: FrameOrigin) => FrameOrigin | void
  /** Emit one measured scene, synchronously or asynchronously. */
  afterMeasure?: MonoTypeOperatorFunction<MeasuredFrame>
  /** Emit one solved scene, synchronously or asynchronously. */
  afterSolve?: MonoTypeOperatorFunction<SolvedFrame>
  /** Synchronous presentation effects before onFrame. */
  afterRender?: (result: RenderedFrame) => undefined
}

/** Optional presentation target, ordered phase extensions and frame observer. */
export interface LandscapeOptions {
  /** Supply a dedicated canvas for an isolated scene. */
  canvas?: HTMLCanvasElement
  plugins?: readonly LandscapePlugin[]
  onFrame?: (frame: Frame) => void
}

/** Start asynchronous renderer selection and return synchronous lifecycle controls. */
export declare function mountLandscape(root?: HTMLElement, options?: LandscapeOptions): {
  invalidate(): void
  dispose(): void
}

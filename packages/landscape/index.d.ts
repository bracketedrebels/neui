/** Diagnostics for a completed scene frame. */
export interface Frame {
  renderer: 'WebGPU' | 'WebGL 2' | 'CPU'
  boxes: number
  ms: number
  reused: boolean
}
/** Optional presentation target and frame observer. */
export interface LandscapeOptions {
  /** Supply a dedicated canvas for an isolated scene. */
  canvas?: HTMLCanvasElement
  onFrame?: (frame: Frame) => void
}
/** Start asynchronous renderer selection and return synchronous lifecycle controls. */
export declare function mountLandscape(root?: HTMLElement, options?: LandscapeOptions): {
  invalidate(): void
  dispose(): void
}

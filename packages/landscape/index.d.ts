export interface Frame {
  renderer: 'WebGL 2' | 'CPU'
  boxes: number
  ms: number
  reused: boolean
}
export interface LandscapeOptions {
  /** Supply a dedicated canvas for an isolated scene. */
  canvas?: HTMLCanvasElement
  onFrame?: (frame: Frame) => void
}
export declare function mountLandscape(root?: HTMLElement, options?: LandscapeOptions): {
  invalidate(): void
  dispose(): void
}

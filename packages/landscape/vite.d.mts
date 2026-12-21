import type { Plugin } from 'vite'
export interface LandscapeBuildOptions {
  /** ID of the host canvas. Without it Landscape appends a viewport overlay. */
  canvasId?: string
  /** Tailwind stylesheet relative to the Vite root. Reads the prefix and @plugin options. */
  entry?: string
  /** Disable HTML bootstrapping for manually mounted scenes. Default true. */
  auto?: boolean
}
export declare function neuiLandscape(options?: LandscapeBuildOptions): Plugin

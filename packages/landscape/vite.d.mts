import type { Plugin } from 'vite'
/** Static inputs for a third-party module. Prefer file URLs relative to import.meta.url. */
export interface PluginFiles {
  readonly name: string
  readonly runtime: string | URL
  readonly css: string | URL
}
/** Register the module's stylesheet and default-exported client factory. */
export declare function definePlugin(files: PluginFiles): PluginFiles
/** Create a named interval module. */
export declare function gap(name?: string): PluginFiles
/** Constrain marked rectangles to the viewport. */
export declare function stickyGeometry(): PluginFiles
/** Build-time scene settings. */
export interface LandscapeBuildOptions {
  /** Modules in execution order. */
  plugins?: readonly PluginFiles[]
  /** Physical Tailwind v4 stylesheet, relative to the Vite root. */
  stylesheet?: string
  /** ID of the host canvas. Without it Landscape appends a viewport overlay. */
  canvasId?: string
  /** Tailwind stylesheet relative to the Vite root. Reads the prefix and @plugin options. */
  entry?: string
  /** Disable HTML bootstrapping for manually mounted scenes. Default true. */
  auto?: boolean
}
/** Configure the Vite integration. */
export declare function neuiLandscape(options?: LandscapeBuildOptions): Plugin

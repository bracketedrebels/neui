import type { Plugin } from 'vite'
/** Exclude a start/length pair in original arc percentages on marked elements. */
export interface IntervalModifier {
  /** Class without the Tailwind prefix. */
  readonly marker: string
  /** Start percentage property. */
  readonly at: `--ls-${string}`
  /** Length percentage property. */
  readonly len: `--ls-${string}`
}
/** Create a named interval, defaulting to ls-gap and its at/len percentages. */
export declare function gap(name?: string): IntervalModifier
/**
 * Keep a recessed frame's two ends and its straight sides available as CSS images.
 * Set the two cap heights and the outer padding on elements marked with ls-freeze.
 */
export declare function freeze(): { readonly marker: 'ls-freeze'; readonly kind: 'freeze' }
/** Build-time scene settings. */
export interface LandscapeBuildOptions {
  /** Optional frame freezing and interval exclusions on the original path. */
  modifiers?: readonly (IntervalModifier | ReturnType<typeof freeze>)[]
  /** ID of the host canvas. Without it Landscape appends a viewport overlay. */
  canvasId?: string
  /** Tailwind stylesheet relative to the Vite root. Reads the prefix and @plugin options. */
  entry?: string
  /** Disable HTML bootstrapping for manually mounted scenes. Default true. */
  auto?: boolean
}
/** Configure the Vite integration. */
export declare function neuiLandscape(options?: LandscapeBuildOptions): Plugin

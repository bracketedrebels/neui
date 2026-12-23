/** Inline SVG, a file relative to Vite root or path data on a square viewBox. Strings use a filled 24-unit viewBox. */
export type Icon =
  | string
  | { svg: string }
  | { file: string }
  | { path: string; size?: number; strokeWidth?: number; fillRule?: CanvasFillRule }
/** Named geometry available in templates. */
export type Icons = Record<string, Icon>
/** Portable operations shared by a Paint Worklet and a 2D context. */
export type Context = Pick<
  CanvasRenderingContext2D,
  | 'save'
  | 'restore'
  | 'translate'
  | 'rotate'
  | 'scale'
  | 'transform'
  | 'beginPath'
  | 'moveTo'
  | 'lineTo'
  | 'closePath'
  | 'bezierCurveTo'
  | 'quadraticCurveTo'
  | 'arc'
  | 'rect'
  | 'clip'
  | 'fill'
  | 'stroke'
  | 'globalAlpha'
  | 'globalCompositeOperation'
  | 'lineWidth'
  | 'lineJoin'
  | 'lineCap'
  | 'fillStyle'
  | 'strokeStyle'
  | 'fillRect'
  | 'clearRect'
>
/** A frame on a 24 by 24 surface. Both endpoints paint into the current transform. */
export type Frame = { ctx: Context; from: () => void; to: () => void; progress: number }
/** Synchronous, self-contained drawing function, transferred to both renderers at build time. */
export type Draw = (frame: Frame) => void
/** An exact direction wins over the automatic inverse of another entry. */
export type Pair<Name extends string = string> = { from: Name; to: Name; draw: Draw; reversible?: boolean }
/** A total motion policy with sparse exceptions. */
export type Preset<Name extends string = string> = { fallback: Draw; pairs?: readonly Pair<Name>[] }
/** Preserve icon keys when exporting geometry from another module. */
export function defineIcons<const T extends Icons>(icons: T): T
/** Preserve pair names for checking against the eventual application's registry. */
export function definePreset<const T extends Preset>(preset: T): T
/** Contextually type an isolated frame callback. */
export function defineTransition(draw: Draw): Draw
/** Blend both alpha masks, keeping overlapping opaque pixels opaque. */
export const crossfade: Draw

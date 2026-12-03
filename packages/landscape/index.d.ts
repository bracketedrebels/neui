export interface LandscapeConfig {
  readonly canvasSelector?: string
  readonly tension: number
  readonly maxFaceCurvature: number
  readonly fieldSize: number
  readonly glyphs: Readonly<Record<string, {
    field: string
    drape?: string
    openings?: string
    contours: readonly (readonly (readonly number[])[])[]
  }>>
}
export interface Landscape {
  refresh(): void
  dispose(): void
}
export function mountLandscape(doc?: Document, config?: LandscapeConfig): Landscape

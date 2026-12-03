import type { Plugin } from 'vite'
export interface LandscapeOptions {
  tension?: number
  maxFaceCurvature?: number
  glyphs?: Readonly<Record<string, string>>
}
export function neuiLandscape(options?: LandscapeOptions): Plugin

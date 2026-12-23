import type { Plugin } from 'vite'
import type { Icons, Preset } from './index.js'

/** Presets can refer only to registered icons. The CSS path is relative to Vite root. */
export type Options<T extends Icons> = {
  icons: T
  presets?: Record<string, Preset<NoInfer<keyof T & string>>> & { default: Preset<NoInfer<keyof T & string>> }
  cssFile?: string
  /** Disable CSS-based registry pruning when styles are built separately. Defaults to true. */
  treeShake?: boolean
}
/** Emit Tailwind definitions and same-origin assets. No arguments installs the menu / close starter. */
export function neuiIcons<const T extends Icons>(options?: Options<T>): Plugin

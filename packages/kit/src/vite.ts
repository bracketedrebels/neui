import { crossfade, defineIcons, definePreset, defineTransition } from '@neui-tools/icons'
import { neuiIcons } from '@neui-tools/icons/vite'
import { gap, stickyGeometry, neuiLandscape } from '@neui-tools/landscape/vite'
import type { Plugin } from 'vite'

/** Geometry on the common 24-unit icon grid. Merge into an existing icons registry when sharing a renderer. */
export const fieldIcons = defineIcons({
  'kit-chevron-down': stroke('M6 9L12 15L18 9'),
  'kit-chevron-up': stroke('M6 15L12 9L18 15'),
  'kit-calendar': stroke('M4 5H20V21H4ZM8 3V7M16 3V7M4 10H20M8 14H10M14 14H16M8 17H10'),
  'kit-search': stroke('M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10ZM15 15L21 21'),
  'kit-clear': stroke('M6 6L18 18M6 18L18 6'),
  'kit-list': stroke('M4 6H5M4 12H5M4 18H5M9 6H20M9 12H20M9 18H20'),
  'kit-tag': stroke('M3 4H12L21 13L13 21L3 11ZM7 8H8'),
  'kit-trash': stroke('M3 6H21M6 6L7 21H17L18 6M9 6V3H15V6M10 10V17M14 10V17'),
  'kit-text': stroke('M4 7V4H20V7M12 4V20M8 20H16'),
  'kit-pencil': stroke('M4 16L17 3L21 7L8 20L3 21ZM14 6L18 10'),
  'kit-person': stroke('M16 7A4 4 0 1 1 8 7A4 4 0 1 1 16 7ZM4 21C4 12 20 12 20 21'),
  'kit-mail': stroke('M3 5H21V19H3ZM3 6L12 13L21 6'),
  'kit-clock': stroke('M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12ZM12 6V12L16 14'),
  'kit-sun': stroke('M16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12ZM12 2V4M12 20V22M2 12H4M20 12H22M5 5L6 6M18 18L19 19M5 19L6 18M18 6L19 5'),
  'kit-moon': stroke('M21 13A9 9 0 1 1 11 3A8 8 0 0 0 21 13Z'),
  'kit-plus': stroke('M4 12H20M12 4V20'),
  'kit-check': stroke('M4 12L9 17L20 6'),
})

/** Register as the fields preset. Reversing the pair uses the same path in reverse. */
export const fieldMotion = definePreset({
  fallback: crossfade,
  pairs: [
    { from: 'kit-chevron-down', to: 'kit-chevron-up', draw: defineTransition(({ ctx, progress }) => {
      const d = 3 - 6 * progress
      ctx.beginPath()
      ctx.lineWidth = 1.65
      ctx.lineJoin = ctx.lineCap = 'round'
      ctx.moveTo(6, 12 - d)
      ctx.lineTo(12, 12 + d)
      ctx.lineTo(18, 12 - d)
      ctx.stroke()
    }) },
    { from: 'kit-tag', to: 'kit-trash', draw: defineTransition(({ ctx, progress: p }) => {
      const q = 1 - p
      ctx.lineWidth = 1.65
      ctx.lineCap = ctx.lineJoin = 'round'
      ctx.beginPath()
      ctx.moveTo(3 + 3 * p, 4 + 2 * p)
      ctx.lineTo(12 + 6 * p, 4 + 2 * p)
      ctx.lineTo(21 - 4 * p, 13 + 8 * p)
      ctx.lineTo(13 - 6 * p, 21)
      ctx.lineTo(3 + 3 * p, 11 - 5 * p)
      ctx.closePath()
      ctx.moveTo(7 + 3 * p, 8 + 2 * p)
      ctx.lineTo(8 + 2 * p, 8 + 9 * p)
      ctx.stroke()
      ctx.globalAlpha = p
      ctx.beginPath()
      ctx.moveTo(3, 6)
      ctx.lineTo(21, 6)
      ctx.moveTo(9, 6)
      ctx.lineTo(9, 3)
      ctx.lineTo(15, 3)
      ctx.lineTo(15, 6)
      ctx.moveTo(14, 10)
      ctx.lineTo(14, 17 - 7 * q)
      ctx.stroke()
    }) },
  ],
})

/** Disable either renderer when the application configures its own. */
export interface KitOptions {
  landscape?: boolean
  icons?: boolean
  /** Set false to mount the DOM bindings manually. */
  auto?: boolean
}

/** One Vite entry for native fields. React and Leaving stay outside the DOM client. */
export function neuiKit({ landscape = true, icons = true, auto = true }: KitOptions = {}): Plugin[] {
  const plugins: Plugin[] = []
  if (landscape) plugins.push(neuiLandscape({ plugins: [gap(), stickyGeometry()], auto: false }))
  if (icons) plugins.push(neuiIcons({
    icons: fieldIcons, presets: { default: { fallback: crossfade }, fields: fieldMotion },
    cssFile: 'neui-kit.generated.css',
  }))
  if (auto) plugins.push({
    name: 'neui:fields',
    transformIndexHtml: {
      order: 'pre',
      handler() {
        return [{
          tag: 'script', attrs: { type: 'module' }, injectTo: 'head',
          children: [
            'import { mountKit, stickyRidges } from "virtual:field-bindings"',
            landscape ? 'import { mountLandscape } from "@neui-tools/landscape"' : '',
            'const dispose = mountKit()',
            landscape ? 'const scene = mountLandscape(document.documentElement, {plugins:[stickyRidges(document.documentElement)]})' : '',
            'if(import.meta.hot) import.meta.hot.dispose(() => {' + (landscape ? 'scene.dispose();' : '') + 'dispose()})',
          ].join(';'),
        }]
      },
    },
    resolveId(id) {
      if (id === 'virtual:field-bindings') return decodeURIComponent(new URL('./dom.js', import.meta.url).pathname)
    },
  })
  return plugins
}

function stroke(path: string) {
  return { path, strokeWidth: 1.65 }
}

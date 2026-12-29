import { icons as heroicons } from '@iconify-json/heroicons'
import { icons as lucide } from '@iconify-json/lucide'
import { iconify } from '@neui-tools/icons-iconify'
import { svg } from '@neui-tools/icons/svg'
import { defineIcons, definePreset, defineTransition, crossfade } from '@neui-tools/icons'
import { dissolve } from '@neui-tools/icon-transition-dissolve'
import { shift } from '@neui-tools/icon-transition-shift'
import { neuiIcons } from '@neui-tools/icons/vite'

/** Configure the preview using only public package entry points. */
export function previewIcons() {
  return neuiIcons({ icons, presets: { default: { fallback: crossfade }, navigation, 'core-navigation': { fallback: crossfade, pairs: navigation.pairs }, dissolve: { fallback: dissolve }, quiet: { fallback: shift } } })
}

const icons = defineIcons({
  ...iconify(heroicons, { prefix: 'heroicons', names: ['play-solid', 'home-solid'] }),
  ...iconify(lucide, { prefix: 'lucide', names: ['pause', 'camera', 'bike'] }),
  mark: svg('<svg viewBox="0 0 24 24"><circle cx="12" cy="7" r="5"/><rect x="4" y="15" width="16" height="6"/></svg>'),
  menu: { path: 'M4 6H20M4 12H20M4 18H20', strokeWidth: 2 },
  close: { path: 'M5 5L19 19M19 5L5 19', strokeWidth: 2 },
  play: 'M6 4L20 12L6 20Z',
  pause: 'M5 4H10V20H5ZM14 4H19V20H14Z',
  check: { path: 'M4 12L10 18L20 6', strokeWidth: 2 },
})
const morph = defineTransition(({ ctx, progress: p }) => {
  ctx.lineWidth = 2
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (const sign of [-1, 1]) {
    ctx.moveTo(4 + p, 12 + sign * (6 + p))
    ctx.lineTo(20 - p, 12 + sign * (6 - 13 * p))
  }
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(4 + 8 * p, 12)
  ctx.lineTo(20 - 8 * p, 12)
  ctx.globalAlpha = 1 - p
  ctx.stroke()
})
const navigation = definePreset({
  fallback: dissolve,
  pairs: [{ from: 'menu', to: 'close', draw: morph }],
})

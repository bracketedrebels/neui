import { svg } from '../svg.js'
import { defineIcons, definePreset, defineTransition, crossfade } from '../index.js'
import { neuiIcons } from '../vite.js'

const icons = defineIcons({ menu: 'M1 1L2 2', close: 'M0 0H2' })
const fallback = defineTransition(({ ctx, from, progress }) => {
  ctx.globalAlpha = progress
  from()
})
const preset = definePreset({ fallback, pairs: [{ from: 'menu', to: 'close', draw: crossfade }] })
neuiIcons({ icons, presets: { default: preset } })
const missing = definePreset({ fallback, pairs: [{ from: 'menu', to: 'other', draw: crossfade }] })
// @ts-expect-error The imported preset requires an icon outside this registry.
neuiIcons({ icons, presets: { default: missing } })
// @ts-expect-error Every custom registry needs a default policy.
neuiIcons({ icons, presets: { navigation: preset } })
// @ts-expect-error Every preset has a fallback.
definePreset({ pairs: [] })
// @ts-expect-error The worklet cannot access the DOM.
defineTransition(({ ctx }) => ctx.canvas)
neuiIcons({ icons: { logo: svg('./logo.svg'), symbol: svg('<svg/>') } })

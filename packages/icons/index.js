export const defineIcons = (icons) => icons
export const definePreset = (preset) => preset
export const defineTransition = (draw) => draw

export function crossfade({ ctx, from, to, progress }) {
  ctx.globalAlpha = 1 - progress
  from()
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = progress
  to()
}

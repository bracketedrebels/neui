import { dimensions, hasLocalLight, sourceRadius } from './scene.js'

// Retain the current slice across small reversals. Allocate one extra strip per
// scrolling axis, independent of document length and the number of figures.
const scrollStep = 128

export function scrollAxis(start, size, cached, moving) {
  if (!cached && !moving) return
  if (cached?.size === size && start >= cached.start && start + size <= cached.end) return cached
  const step = Math.min(scrollStep, Math.max(1, Math.ceil(size / 2)))
  const edge = Math.floor(start / step) * step
  return { start: edge, end: edge + size + step, size }
}

// Include off-screen height samples for shadow rays and off-screen emitters.
export function visibleScene(all, view, material, globalPower, panX = false, panY = false) {
  let high = 0, low = 0, localReach = 0
  for (const a of all) {
    const extent = Math.abs(a.e) * (1 + Math.abs(a.curve) * material.maxFaceCurvature)
    if (a.e > 0) high = Math.max(high, extent)
    else low = Math.max(low, extent)
    for (const s of a.sources) {
      if (s.power <= 0) continue
      const radius = sourceRadius(a, s)
      if (radius > 0) localReach = Math.max(localReach, 100 + 77 * Math.sqrt(s.power), radius + 1.3)
    }
  }
  const reach = Math.max(globalPower > 0 ? (high + low) / 0.2 : 0, localReach)
  let { left, top, right, bottom } = view
  const actors = []
  for (const a of all) {
    if (!(a.w > 0 && a.h > 0) || (!a.e && !hasLocalLight(a))) continue
    const pad = dimensions(a, material).span + 3
    const x0 = a.x - a.w / 2 - pad, x1 = a.x + a.w / 2 + pad
    const y0 = a.y - a.h / 2 - pad, y1 = a.y + a.h / 2 + pad
    if (x1 + reach < view.left || x0 - reach > view.right || y1 + reach < view.top || y0 - reach > view.bottom) continue
    actors.push(a)
    left = Math.min(left, Math.max(x0, view.left - reach))
    right = Math.max(right, Math.min(x1, view.right + reach))
    top = Math.min(top, Math.max(y0, view.top - reach))
    bottom = Math.max(bottom, Math.min(y1, view.bottom + reach))
  }
  // Round the required shadow margin out on scrolling axes. Nearby sticky
  // casters can move within it without reallocating the render targets.
  const margin = distance => Math.ceil(distance / scrollStep) * scrollStep
  if (panX) {
    left = view.left - margin(view.left - left)
    right = view.right + margin(right - view.right)
  }
  if (panY) {
    top = view.top - margin(view.top - top)
    bottom = view.bottom + margin(bottom - view.bottom)
  }
  left = Math.floor(left); top = Math.floor(top)
  return { left, top, w: Math.ceil(right) - left, h: Math.ceil(bottom) - top,
    actors: actors.map(a => ({ ...a, x: a.x - left, y: a.y - top })) }
}

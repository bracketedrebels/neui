import { grooveBox } from './boxes.js'

/**
 * Cache three horizontal slices of a recessed box in caller-owned canvases.
 * Only the straight row stretches. The browser positions the two ends.
 */
export function frameCache() {
  const active = new Map()
  function retire(keep) {
    for (const [el, entry] of active) {
      if (keep?.has(el)) continue
      for (const canvas of entry.parts) canvas.width = 0
      active.delete(el)
    }
  }

  return {
    clear: () => retire(),
    prepare(items, scene, canvas, W, H, draw) {
      // Validate the entire scene before borrowing the shared buffer. Mixed
      // or intersecting shapes still need the ordinary union and lighting pass.
      const plans = new Map()
      const updates = []
      for (const g of items) {
        const next = plan(g, canvas, W, H)
        if (!next || overlaps(plans, next)) {
          retire()
          return null
        }
        const { cuts, box, width, top, bottom } = next
        const { el, edge, bevel, z } = g
        const key = JSON.stringify([box, cuts, width, top, bottom, g.width, edge, bevel, z,
          scene.sun, scene.sunColor, scene.amp, scene.angle])
        plans.set(el, next)
        const cached = active.get(el)
        if (cached?.key === key && cached.parts.every(part => el.contains(part) && part.width === width)) continue
        const parts = ['top', 'sides', 'bottom'].map(name =>
          el.querySelector('canvas[data-ls-slice="' + name + '"]'))
        const contexts = parts.map(part => part?.getContext('2d'))
        if (!contexts.every(Boolean)) {
          retire()
          return null
        }
        updates.push({ ...next, g, contexts, parts, key })
      }
      retire(plans)
      for (const { g, box, width, top, bottom, contexts, parts, key } of updates) {
        const { el, edge, bevel, z } = g
        // Copy the unlit material before presenting the normal lighting pass.
        draw({ slice: box, lamps: [], width: g.width, edge, bevel, z })
        const heights = [top, 2, bottom]
        let y = 0
        contexts.forEach((ctx, i) => {
          const height = heights[i]
          if (ctx.canvas.width !== width) ctx.canvas.width = width
          if (ctx.canvas.height !== height) ctx.canvas.height = height
          ctx.globalCompositeOperation = 'copy'
          ctx.drawImage(canvas, 0, y, width, height, 0, 0, width, height)
          y += height
        })
        active.set(el, { parts, key })
      }
      return { painted: updates.length > 0 }
    },
  }
}

function plan(g, canvas, W, H) {
  const cuts = g.el.getAttribute('data-ls-slices')
  if (!cuts) return null
  const frame = grooveBox(g)
  if (!frame) return null
  const [x, y, hx, hy, r, a, b] = frame
  const values = cuts.trim().split(/\s+/).map(Number)
  if (values.length !== 3 || !values.every(Number.isFinite)) return null
  const [upper, lower, pad] = values
  const pixel = W / canvas.width
  const reach = g.width / 2 + Math.max(1.12 * pixel, g.bevel)
  if (!(r > reach && pad > reach && upper >= r && lower >= r)) return null
  const width = Math.round((2 * hx + 2 * pad) / pixel)
  const top = Math.round((upper + pad) * canvas.height / H)
  const bottom = Math.round((lower + pad) * canvas.height / H)
  if (width > canvas.width || top + 2 + bottom > canvas.height) return null
  const half = ((top + 2 + bottom) * H / canvas.height - 2 * pad) / 2
  // The software strip painter must be able to draw this compact sample
  // without falling back to an arbitrary path with segment coordinates.
  if (reach + pixel >= Math.min(hx, half)) return null
  // Exclusion percentages can lose decimal places when the visible height
  // changes. Stabilise their local endpoints on the CSS layout grid.
  const cut = value => b > a ? Math.round((value - x + hx) * 64) / 64 + pad : 0
  const box = [pad + hx, pad + half, hx, half, r, cut(a), cut(b)]
  return { cuts, box, width, top, bottom,
    left: x - hx - reach, right: x + hx + reach, start: y - hy - reach, end: y + hy + reach }
}

function overlaps(plans, a) {
  for (const b of plans.values()) {
    if (a.left < b.right && a.right > b.left && a.start < b.end && a.end > b.start) return true
  }
  return false
}

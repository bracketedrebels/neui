import { cornerLength, grooveBox } from './boxes.js'

/**
 * Borrow the scene's existing colour swatch to encode small CSS backgrounds.
 * Each element owns just the three image properties while its frame is eligible.
 */
export function frameCache(swatch) {
  // Keep the last material for an owner that leaves the viewport. It can
  // re-enter after a disclosure without three synchronous GPU readbacks.
  const materials = new WeakMap()
  const active = new Map()
  function retire(keep) {
    for (const [el, entry] of active) {
      if (keep?.has(el)) continue
      properties.forEach((name, i) => el.style.setProperty(name, entry.previous[i]))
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
        const { box, width, top, bottom } = next
        const { el, edge, bevel, z } = g
        // Neither the scroll translation nor a change in viewport height
        // alters the material. Rounding the buffer height can change half.
        const [, , hx, , r, a, b, corner, br] = box
        const key = JSON.stringify([hx, r, a, b, corner, br, g.frozen, width, top, bottom, g.width, edge, bevel, z,
          scene.sun, scene.sunColor, scene.amp, scene.angle])
        plans.set(el, next)
        if (active.get(el)?.key !== key) updates.push({ ...next, g, key })
      }
      retire(plans)
      let painted = false
      for (const { g, box, width, top, bottom, key } of updates) {
        const { el, edge, bevel, z } = g
        let material = materials.get(el)
        if (material?.key !== key) {
          draw({ slice: box, lamps: [], width: g.width, edge, bevel, z })
          painted = true
          let y = 0
          const urls = [top, 2, bottom].map(height => {
            swatch.canvas.width = width
            swatch.canvas.height = height
            swatch.drawImage(canvas, 0, y, width, height, 0, 0, width, height)
            y += height
            return 'url("' + swatch.canvas.toDataURL() + '")'
          })
          material = { key, urls }
          materials.set(el, material)
        }
        const previous = active.get(el)?.previous ?? properties.map(name => el.style.getPropertyValue(name))
        properties.forEach((name, i) => el.style.setProperty(name, material.urls[i]))
        active.set(el, { previous, key })
      }
      return { painted }
    },
  }
}

/**
 * Express lamp endpoints relative to the anchored end, so the opposite
 * end can move without invalidating the emission texture. The distance
 * from the bottom edge to half the perimeter depends only on the radii.
 */
export function pinnedLamps(g, side) {
  const box = grooveBox(g)
  if (!box || (side !== 'top' && side !== 'bottom')) return null
  const [x, y, hx, hy, radius, a, b, corner, endRadius] = box
  const half = g.L / 2
  const right = corner
    ? 2 * hx + hy - 2 * radius + cornerLength(g.L, hx, hy, radius, endRadius)
    : half / 2 + hx - radius
  const left = corner ? g.L - hy : right + half
  const lower = side === 'bottom'
  const lamps = []
  for (const { at, len, ...light } of g.lamps) {
    if (!light.power) continue
    const from = at * g.L
    const to = from + len * g.L
    const withinEnd = lower ? from >= right && to <= left : to <= right || from >= left
    if (!withinEnd || to > g.L) return null
    const start = lower ? half : from < right ? 0 : g.L
    lamps.push([snap(from - start), snap(to - start), light])
  }
  return [side, x, snap(lower ? y + hy : y - hy), hx, radius, snap(a), snap(b), corner, endRadius,
    g.width, g.z, g.bevel, g.edge, lamps]
}

// CSS percentage serialization can perturb a fixed endpoint by a few thousandths of a pixel.
const snap = value => Math.round(value * 16) / 16
const properties = ['--ls-frame-top', '--ls-frame-sides', '--ls-frame-bottom']

function plan(g, canvas, W, H) {
  if (!g.frozen?.every(Number.isFinite)) return null
  const frame = grooveBox(g)
  if (!frame) return null
  const [x, y, hx, hy, r, a, b, corner, endRadius] = frame
  const [upper, lower, pad] = g.frozen
  const pixel = W / canvas.width
  const reach = g.width / 2 + Math.max(1.12 * pixel, g.bevel)
  if (!(r > reach && pad > reach && upper >= r && lower >= r)) return null
  if (corner && (b + reach > upper || endRadius <= reach)) return null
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
  const local = value => Math.round(value * 64) / 64
  const cut = value => b > a ? local(value - x + hx) + pad : 0
  const box = [pad + hx, pad + half, hx, half, r]
  if (corner) box.push(local(a), local(b), true, endRadius)
  else box.push(cut(a), cut(b))
  return { box, width, top, bottom,
    left: x - hx - reach, right: x + hx + reach, start: y - hy - reach, end: y + hy + reach }
}

function overlaps(plans, a) {
  for (const b of plans.values()) {
    if (a.left < b.right && a.right > b.left && a.start < b.end && a.end > b.start) return true
  }
  return false
}

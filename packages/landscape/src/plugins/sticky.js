import { map } from 'rxjs'

/** Project marked rectangles without changing native layout. */
export default function create({ marker }) {
  return {
    beforeGeometry: map((scene) => ({
      ...scene,
      shapes: scene.shapes.map((shape) => {
        if (shape.kind !== 'rectangle' || !shape.markers.includes(marker)) return shape
        const value = (key) => shape.properties['--ls-sticky-' + key]
        const strength = Number(value('strength') || 1)
        if (!strength || !Number.isFinite(strength)) return shape
        const sides = {}
        const names = ['block-start', 'block-end', 'inline-start', 'inline-end']
        if (names.some((name) => value(name) && value(name) !== 'unset-side')) {
          const physical = directions(shape.writingMode, shape.direction)
          names.forEach((name, i) => {
            const inset = parseFloat(value(name))
            if (Number.isFinite(inset)) sides[physical[i]] = inset
          })
        } else {
          sides.top = parseFloat(value('top')) || 0
          sides.bottom = parseFloat(value('bottom')) || 0
        }
        return projectRectangle(scene.viewport, sides, strength, shape)
      }),
    })),
  }
}

function directions(mode = 'horizontal-tb', direction) {
  const horizontal = mode === 'horizontal-tb' || !mode
  const block = horizontal ? ['top', 'bottom'] : mode.endsWith('-rl') ? ['right', 'left'] : ['left', 'right']
  const inline = horizontal ? ['left', 'right'] : ['top', 'bottom']
  if ((direction === 'rtl') !== (mode === 'sideways-lr')) inline.reverse()
  return [...block, ...inline]
}

// Resolve limits once in the same CSS pixels used by all other geometry plugins.
function projectRectangle(viewport, sides, strength, shape) {
  const bounds = { ...shape.bounds }
  const attachment = { x: 0, y: 0, ...shape.attachment }
  const deforms = { ...shape.deforms }
  const spans = { ...shape.spans }
  const constrain = (axis, start, end, size) => {
    if (sides[start] == null && sides[end] == null) return
    const a = bounds[start], b = a + bounds[size]
    const lo = sides[start] ?? -Infinity
    const hi = sides[end] == null ? Infinity : viewport[size] - sides[end]
    if (lo >= hi || b <= lo || a >= hi) return
    const first = a + strength * Math.max(0, lo - a)
    const last = b - strength * Math.max(0, b - hi)
    if (first > last) {
      bounds[start] = b <= hi ? b : a >= lo ? a : (first + last) / 2
      bounds[size] = 0
    } else {
      bounds[start] = first
      bounds[size] = last - first
    }
    // Describe the two end positions even when neither or both are currently pinned.
    // The presenter can cross a stop before the next layout measurement.
    if (strength === 1 && shape.attachment && !deforms[axis]) {
      spans[axis] = { start: a, end: b, min: lo, max: hi, speed: 1 - attachment[axis] }
    }
    const before = a <= lo, after = b >= hi
    if (before !== after) deforms[axis] = true
    if (before && after) attachment[axis] += (1 - attachment[axis]) * strength
  }
  constrain('x', 'left', 'right', 'width')
  constrain('y', 'top', 'bottom', 'height')
  return { ...shape, bounds, attachment, deforms, spans }
}

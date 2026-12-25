import { map } from 'rxjs'

/** Constrain a semantic border to the viewport without resizing its DOM element. */
export default function create({ marker }) {
  return {
    beforeGeometry: map((scene) => ({
      ...scene,
      shapes: scene.shapes.map((shape) => {
        if (shape.kind !== 'rectangle' || !shape.markers.includes(marker)) return shape
        const { bounds, properties } = shape
        const amount = Math.min(1, Math.max(0, Number(properties['--ls-sticky-strength'] || '1')))
        if (!amount) return shape
        const upper = parseFloat(properties['--ls-sticky-top']) || 0
        const lower = scene.viewport.height - (parseFloat(properties['--ls-sticky-bottom']) || 0)
        const bottom = bounds.top + bounds.height
        if (bottom <= upper || lower <= bounds.top || upper >= lower) return shape
        const top = bounds.top + amount * Math.max(0, upper - bounds.top)
        const height = bottom - amount * Math.max(0, bottom - lower) - top
        return { ...shape, bounds: { ...bounds, top, height } }
      }),
    })),
  }
}

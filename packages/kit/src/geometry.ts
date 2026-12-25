/** Measured geometry of a rounded field in local CSS pixels. */
export interface Contour {
  width: number
  height: number
  radius: number
  actionRadius?: number
  caption?: { right: number; drop: number }
}

/** Cut the caption across the path seam, keeping both lamps on the original perimeter. */
export function contour({ width, height, radius, actionRadius, caption }: Contour) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2))
  const tl = caption ? 0 : r
  const br = caption ? Math.max(0, Math.min(actionRadius ?? r, r)) : r
  const arc = Math.PI / 2
  const length = 2 * (width + height) - (2 - arc) * (tl + 2 * r + br)
  const percent = (distance: number) => 100 * distance / length + '%'
  const top = caption ? Math.max(0, Math.min(width - r, caption.right)) : 0
  const drop = caption ? Math.max(0, Math.min(height - r, caption.drop)) : 0
  const right = width - tl - r + arc * r
  const left = length - arc * tl
  return {
    gapAt: percent(drop ? length - drop : 0),
    gapLength: percent(drop + top),
    lights(y: number, band: number) {
      // Tangent points can differ on the same row. Measure each side from its own top.
      const start = caption ? drop : r * (1 - arc)
      const end = height + Math.min(r, br) * (arc - 1)
      const center = Math.max(start, Math.min(end, y))
      const half = Math.max(0, Math.min(band / 2, center - start, end - center))
      return {
        rightAt: percent(right + center - r - half),
        leftAt: percent(left - (center - tl) - half),
        span: percent(2 * half),
      }
    },
  }
}

/** Constrain both edges in viewport pixels. A short field travels as one piece. */
export function visibleRidge({ top, height, upper, lower, header, footer, radius }: {
  top: number
  height: number
  upper: number
  lower: number
  header: number
  footer: number
  radius: number
}) {
  const minimum = Math.min(height, Math.max(radius * 2, header + footer))
  const bottom = top + height
  if (lower - upper < minimum) return { start: top, end: bottom, minimum: height }
  return {
    start: Math.max(top, Math.min(upper, bottom - minimum)),
    end: Math.min(bottom, Math.max(lower, top + minimum)),
    minimum,
  }
}

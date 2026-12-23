/** Measured geometry of a rounded field in local CSS pixels. */
export interface Contour {
  width: number
  height: number
  radius: number
  labelStart: number
  labelWidth: number
}

/** Resolve the gap once per layout, then project a focus band onto both sides of the original path. */
export function contour({ width, height, radius, labelStart, labelWidth }: Contour) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2))
  const straight = width - 2 * r
  const side = height - 2 * r
  const quarter = Math.PI * r / 2
  const length = 2 * (straight + side + 2 * quarter)
  const percent = (distance: number) => 100 * distance / length + '%'
  const start = Math.min(straight, Math.max(0, labelStart - r))
  const cut = Math.max(0, Math.min(straight - start, labelWidth))
  const right = straight + quarter
  const left = length - quarter
  return {
    gapAt: percent(start),
    gapLength: percent(cut),
    lights(y: number, band: number) {
      // Allow the light to round each corner as the source passes a pinned end.
      const distance = Math.min(side + quarter, Math.max(-quarter, y - r))
      const half = Math.max(0, Math.min(band / 2, quarter + distance, side + quarter - distance))
      return {
        rightAt: percent(right + distance - half),
        leftAt: percent(left - distance - half),
        span: percent(2 * half),
      }
    },
  }
}

// A smooth distance to an outline for the unsupported fabric. The integral of
// ds / |p-q|³ along an infinite straight edge is 2 / distance². Summing the
// segment integrals gives a continuous slope even between two competing edges.
export function bakeGlyphDrape(contours, size) {
  const edges = contours.flatMap((points) =>
    points
      .map(([ax, ay], i) => {
        const [bx, by] = points[(i + 1) % points.length]
        return [ax, ay, bx, by, Math.hypot(bx - ax, by - ay)]
      })
      .filter((edge) => edge[4] > 0),
  )
  const coordinates = Array.from({ length: size }, (_, i) => {
    const t = (2 * i) / (size - 1) - 1
    return t / (1 - 0.75 * Math.abs(t))
  })
  const grid = new Float32Array(size * size)
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = coordinates[i],
        y = coordinates[j]
      let integral = 0,
        inside = false
      for (const [ax, ay, bx, by, length] of edges) {
        const ux = ax - x,
          uy = ay - y,
          vx = bx - x,
          vy = by - y
        const ra = Math.hypot(ux, uy),
          rb = Math.hypot(vx, vy),
          product = ra * rb
        integral += (length * (ra + rb)) / Math.max(1e-20, product * (product + ux * vx + uy * vy))
        if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside
      }
      grid[j * size + i] = (inside ? -1 : 1) * Math.min(7.99, Math.sqrt(2 / integral))
    }
  return grid
}

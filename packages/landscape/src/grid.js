/** Index visible atlas rectangles in screen pixels, preserving draw order. */
export function screenGrid(tiles, width, height, limit) {
  if (tiles.length < 9) return null
  const size = Math.max(32, Math.ceil(Math.max(width, height) / 64))
  const columns = Math.ceil(width / size)
  const rows = Math.ceil((columns * Math.ceil(height / size)) / 4)
  if (rows > limit) return null
  // Two RGBA texels per cell. IDs start at one, leaving zero as the terminator.
  const data = new Float32Array(rows * 32)
  for (let i = 0; i < tiles.length; i++) {
    const { x, y, tw, th } = tiles[i]
    const right = Math.ceil(Math.min(width, x + tw) / size),
      bottom = Math.ceil(Math.min(height, y + th) / size)
    for (let v = Math.floor(y / size); v < bottom; v++) {
      for (let u = Math.floor(x / size); u < right; u++) {
        const base = (v * columns + u) * 8
        if (data[base] < 0) continue
        let k = 0
        while (k < 8 && data[base + k]) k++
        if (k === 8) data[base] = -1
        else data[base + k] = i + 1
      }
    }
  }
  return { columns, size, rows, data }
}

import { padding, tileIdentity } from './material.js'

/** Pack the same contour, light, stroke and spatial records for both GPU APIs. */
export function metadata(items, atlas, grid, limit) {
  const meta = [],
    ranges = []
  let tileIndex = 0
  items.forEach((g) => {
    if (!needsAtlas(g)) {
      // A negative tile flag selects an analytic contour in CSS coordinates.
      const [cx, cy, hx, hy, r] = g.box
      meta.push(cx, cy, hx, hy, r, 0, 0, -1, g.width, g.z, g.edge, g.bevel, ...emptyBox)
      return
    }
    const a = atlas.tiles[tileIndex++]
    meta.push(a.x, a.y, a.tw, a.th, a.u, a.v, g.L, g.source?.closed ? 2 : +g.closed, g.turns ? -g.width : g.width, g.z, g.edge, g.bevel)
    // A negative width indexes four corner records before the stroke ranges.
    if (g.turns) for (const turn of g.turns) ranges.push(...turn)
    for (const l of g.lamps) meta.push(l.at, l.len, l.w, l.shift ? 0 : l.power, ...l.color, l.offset)
    meta.push(g.end, g.shape, ranges.length / 8, g.whole ? -g.paths.length : g.paths.length)
    // Offset filaments terminate along the wall normal, even on a round support cap.
    for (const p of g.paths) {
      const a = g.segments[p.first],
        b = g.segments[p.last]
      ranges.push(
        p.start,
        p.end,
        p.before ? -p.before : +p.left,
        p.after ? -p.after : +p.right,
        -a[3] / a[4],
        a[2] / a[4],
        -b[3] / b[4],
        b[2] / b[4],
      )
    }
  })
  const rows = Math.max(1, items.length + Math.ceil(ranges.length / 32))
  if (rows > limit) throw Error('Слишком много штрихов для атласа')
  // Atlas order matches scene order only when every support has a tile.
  const indexed = grid && atlas.tiles.length === items.length && rows + grid.rows <= limit
  const packed = new Float32Array((rows + (indexed ? grid.rows : 0)) * 32)
  if (indexed) packed.set(grid.data, rows * 32)
  packed.set(meta)
  packed.set(ranges, meta.length)
  return { packed, indexed, rows }
}

export function needsAtlas(g) {
  return !g.box || !g.closed || g.lamps.some((l) => l.power > 0)
}

// Round the margin up so small changes in offset and width reuse the same GPU atlas.
export function margin(g) {
  return Math.ceil(padding(g) / 8) * 8
}

/** Compare packed tile contents independently of their destination on screen. */
export function rasterKey(items, atlas, pix) {
  return JSON.stringify([pix, atlas.aw, atlas.ah, atlas.tiles.map((tile, i) =>
    [tile.u, tile.v, ...tileIdentity(items[i], tile, pix)])])
}

const emptyBox = Array(20).fill(0)

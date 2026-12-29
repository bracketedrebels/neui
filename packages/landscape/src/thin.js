/** Trace each glyph independently and preserve isolated dots. */
export function centerline(groups) {
  document.body.append(helper)
  try {
    return groups.map(({ path, glyph }) => {
      const dots = new Set()
      const lines = traceGlyph(path).map((line, i) => {
        if (line.isolated) dots.add(i)
        return describeLine(line)
      })
      return { glyph, path: lines.join(' '), dots }
    })
  } finally {
    helper.remove()
  }
}

const probe = document.createElementNS('http://www.w3.org/2000/svg', 'path')
const helper = document.createElementNS(probe.namespaceURI, 'svg')
helper.setAttribute('width', '0')
helper.setAttribute('height', '0')
helper.style.position = 'absolute'
helper.append(probe)
function traceGlyph(d) {
  const node = probe
  node.setAttribute('d', d)
  const b = node.getBBox()
  if (!b.width || !b.height) return []
  const r = Math.min(12, 240 / Math.max(b.width, b.height)),
    w = Math.ceil(b.width * r) + 8,
    h = Math.ceil(b.height * r) + 8
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })
  ctx.setTransform(r, 0, 0, r, 4 - b.x * r, 4 - b.y * r)
  ctx.fill(new Path2D(d), 'nonzero')
  const pixels = ctx.getImageData(0, 0, w, h).data,
    mask = new Uint8Array(w * h),
    active = []
  for (let i = 0; i < mask.length; i++)
    if (pixels[4 * i + 3] > 100) {
      mask[i] = 1
      active.push(i)
    }
  const dirs = [-w, 1 - w, 1, 1 + w, w, w - 1, -1, -1 - w]
  // Zhang-Suen parallel thinning. Two complementary passes preserve connectivity.
  for (let change = true; change; ) {
    change = false
    for (let pass = 0; pass < 2; pass++) {
      const remove = []
      for (const i of active) {
        if (!mask[i]) continue
        const a = mask[i - w],
          b = mask[i + 1],
          c = mask[i + w],
          d = mask[i - 1]
        if (pass ? a * d * (b + c) : b * c * (a + d)) continue
        let N = 0,
          T = 0,
          last = mask[i - w - 1]
        for (const dir of dirs) {
          const p = mask[i + dir]
          N += p
          T += p * (1 - last)
          last = p
        }
        if (N >= 2 && N <= 6 && T === 1) remove.push(i)
      }
      for (const i of remove) mask[i] = 0
      if (remove.length) change = true
    }
  }
  const graph = new Map(),
    lines = [],
    junctions = new Set()
  for (const i of active)
    if (mask[i]) {
      const links = new Set()
      dirs.forEach((v, k) => {
        if (mask[i + v] && (!(k % 2) || !(mask[i + dirs[k - 1]] || mask[i + dirs[(k + 1) % 8]]))) links.add(i + v)
      })
      graph.set(i, links)
      if (links.size >= 3) junctions.add(i)
    }
  const pos = (i) => [b.x + ((i % w) - 3.5) / r, b.y + (Math.floor(i / w) - 3.5) / r]
  const dot = ([x, y]) =>
    Object.assign(
      [
        [x - 0.35, y],
        [x + 0.35, y],
      ],
      { isolated: true },
    )
  if (!graph.size) return [dot([b.x + b.width / 2, b.y + b.height / 2])]
  for (const [i, set] of graph) if (!set.size) lines.push(dot(pos(i)))
  // Start near the leftmost pen tip, then continue straight at junctions.
  while (true) {
    let start,
      score = Infinity
    for (const [i, set] of graph)
      if (set.size) {
        const v = (set.size === 1 ? 0 : 10000) + (i % w) + 0.06 * Math.floor(i / w)
        if (v < score) {
          start = i
          score = v
        }
      }
    if (start === undefined) break
    let i = start,
      ids = [i]
    while (graph.get(i).size) {
      let best = -Infinity,
        next
      const [x, y] = pos(i),
        [u, v] = pos(ids[Math.max(0, ids.length - 6)])
      for (const j of graph.get(i)) {
        const [a, b] = pos(j),
          dx = a - x,
          dy = b - y
        const rank = ((x - u) * dx + (y - v) * dy) / Math.hypot(dx, dy)
        if (rank > best) {
          next = j
          best = rank
        }
      }
      graph.get(i).delete(next)
      graph.get(next).delete(i)
      ids.push(next)
      i = next
    }
    if (ids.length < 5 && lines.length) continue
    if (junctions.has(ids.at(-1)) && !junctions.has(ids[0])) ids.reverse()
    const p = ids.map(pos),
      line = []
    for (let k = 0; k < p.length; k += 3) {
      const part = p.slice(Math.max(0, k - 2), k + 3)
      line.push([0, 1].map((a) => part.reduce((s, q) => s + q[a], 0) / part.length))
    }
    line.push(p.at(-1))
    lines.push(line)
  }
  return lines.sort((a, b) => b.length - a.length)
}
function describeLine(line) {
  const pair = (p) => p.map((x) => +x.toFixed(3)).join(' ')
  let q = 'M' + pair(line[0])
  for (let i = 1; i < line.length - 1; i++)
    q += ' Q' + pair(line[i]) + ' ' + pair(line[i].map((x, j) => (x + line[i + 1][j]) / 2))
  return q + ' L' + pair(line.at(-1))
}

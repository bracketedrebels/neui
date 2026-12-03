import { bakeGlyphDrape } from './src/glyph-drape.js'
import { parsePathData } from './src/path-data.mjs'
import { enclosedTexels, pathMetrics } from './src/geometry.js'

const id = 'virtual:neui-landscape'
export const fieldSize = 129

// Accept a standard SVG d attribute or already normalized closed subpaths.
// Bake the distance field and keep the original outline for travelling lamps.
export function prepareGlyph(input) {
  const paths = typeof input === 'string' ? parsePathData(input) : input
  const contours = paths
    .map((commands) => {
      const points = []
      for (const [op, ...v] of commands) {
        if (op === 'Z') continue
        if (op === 'M' || op === 'L') {
          points.push(v)
          continue
        }
        const p = points.at(-1)
        if (!p || !['Q', 'C'].includes(op)) throw Error('Expected absolute SVG M/L/Q/C/Z commands')
        for (let k = 1; k <= 24; k++) {
          const t = k / 24,
            u = 1 - t
          points.push(
            [0, 1].map((j) =>
              op === 'Q'
                ? u * u * p[j] + 2 * u * t * v[j] + t * t * v[j + 2]
                : u ** 3 * p[j] + 3 * u * u * t * v[j] + 3 * u * t * t * v[j + 2] + t ** 3 * v[j + 4],
            ),
          )
        }
      }
      return points
    })
    .filter((points) => points.length >= 3)
  const all = contours.flat(),
    xs = all.map((p) => p[0]),
    ys = all.map((p) => p[1])
  const left = Math.min(...xs),
    right = Math.max(...xs),
    top = Math.min(...ys),
    bottom = Math.max(...ys)
  const half = Math.max(right - left, bottom - top) / 1.82
  if (!Number.isFinite(half) || half <= 0) throw Error('Empty glyph')
  const normalized = contours.map((path) =>
    path.map(([x, y]) => [
      +((x - (left + right) / 2) / half).toFixed(6),
      +((y - (top + bottom) / 2) / half).toFixed(6),
    ]),
  )
  const edges = normalized
    .flatMap((p) => pathMetrics(p).edges)
    .map(({ a, b }) => {
      const dx = b[0] - a[0],
        dy = b[1] - a[1]
      return [a[0], a[1], dx, dy, 1 / (dx * dx + dy * dy)]
    })
  const bytes = Buffer.alloc(fieldSize * fieldSize * 2)
  for (let y = 0; y < fieldSize; y++)
    for (let x = 0; x < fieldSize; x++) {
      const px = (x * 2) / (fieldSize - 1) - 1,
        py = (y * 2) / (fieldSize - 1) - 1
      let inside = false,
        best = Infinity
      for (const [sx, sy, dx, dy, inv] of edges) {
        const vx = px - sx,
          vy = py - sy
        if (sy > py !== sy + dy > py && vx < (vy * dx) / dy) inside = !inside
        const t = Math.max(0, Math.min(1, (vx * dx + vy * dy) * inv))
        best = Math.min(best, (vx - t * dx) ** 2 + (vy - t * dy) ** 2)
      }
      bytes.writeInt16LE(
        Math.round(Math.min(1.999, Math.sqrt(best)) * (inside ? -1 : 1) * 16384),
        2 * (y * fieldSize + x),
      )
    }
  const grid = Int16Array.from({ length: fieldSize * fieldSize }, (_, i) => bytes.readInt16LE(i * 2))
  const openings = enclosedTexels(grid, fieldSize)
  const drape = Buffer.alloc(bytes.length)
  bakeGlyphDrape(normalized, fieldSize).forEach((value, i) => drape.writeInt16LE(Math.round(value * 4096), 2 * i))
  return {
    contours: normalized,
    field: bytes.toString('base64'),
    drape: drape.toString('base64'),
    openings: openings ? Buffer.from(openings).toString('base64') : '',
  }
}

export function neuiLandscape({ tension = 0.58, maxFaceCurvature = 0.55, glyphs = {}, canvasSelector } = {}) {
  if (canvasSelector !== undefined && (typeof canvasSelector !== 'string' || !canvasSelector.trim()))
    throw Error('canvasSelector must be a non-empty CSS selector')
  for (const [name, value] of Object.entries({ tension, maxFaceCurvature }))
    if (!Number.isFinite(value) || value < 0 || value > 1) throw Error(name + ' must be in [0,1]')
  return {
    name: 'neui:landscape',
    transformIndexHtml: { order: 'pre', handler() {
      return [{ tag: 'script', attrs: { type: 'module' },
        children: 'import "virtual:neui-landscape/client"', injectTo: 'head-prepend' }]
    } },
    resolveId(key) {
      if (key === id || key === id + '/client') return '\0' + key
    },
    load(key) {
      if (key === '\0' + id + '/client') return [
        'import "@neui-tools/landscape/styles.css"',
        'import { mountLandscape } from "@neui-tools/landscape"',
        'import config from "virtual:neui-landscape"',
        'const scene = mountLandscape(document, config)',
        'if (import.meta.hot) import.meta.hot.dispose(() => scene.dispose())',
      ].join('\n')
      if (key !== '\0' + id) return
      const prepared = Object.fromEntries(Object.entries(glyphs).map(([name, paths]) => [name, prepareGlyph(paths)]))
      return 'export default ' + JSON.stringify({ tension, maxFaceCurvature, fieldSize, glyphs: prepared, canvasSelector })
    },
  }
}

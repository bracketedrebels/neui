/** A local primitive with independent point evaluation and arc length. */
export function line(x, y, u, v) {
  return { kind: 'line', from: [x, y], to: [u, v], length: Math.hypot(u - x, v - y) }
}

/** Preserve reversals, including collinear curves with coincident endpoints. */
export function bezier(points) {
  const [x, y] = points[0],
    [u, v] = points.at(-1)
  const dx = u - x,
    dy = v - y,
    l2 = dx * dx + dy * dy
  let prior = 0
  if (
    l2 &&
    points.slice(1, -1).every(([a, b]) => {
      const p = (a - x) * dx + (b - y) * dy
      const ok = (a - x) * dy === (b - y) * dx && p >= prior && p <= l2
      prior = p
      return ok
    })
  )
    return line(x, y, u, v)
  const cubic = points.length === 4
  const coefficients = (axis) => {
    const [a, b, c, d] = points.map((p) => p[axis])
    return cubic ? [a, 3 * (b - a), 3 * (c - 2 * b + a), d - 3 * c + 3 * b - a] : [a, 2 * (b - a), c - 2 * b + a, 0]
  }
  const X = coefficients(0),
    Y = coefficients(1)
  const value = ([a, b, c, d], t) => a + t * (b + t * (c + t * d))
  const speed = ([, b, c, d], t) => b + t * (2 * c + 3 * t * d)
  // Split at stationary coordinates. Even a very short reversal on the
  // chord can be invisible to midpoint flatness tests.
  const breaks = [...new Set([...stationary(X), ...stationary(Y)])].filter((t) => t > 0 && t < 1).sort((a, b) => a - b)
  const length = [...breaks, 1].reduce((sum, end, i) => {
    const start = i ? breaks[i - 1] : 0
    return (
      sum +
      (end - start) *
        integral((s) => {
          const t = start + s * (end - start)
          return Math.hypot(speed(X, t), speed(Y, t))
        })
    )
  }, 0)
  return {
    kind: cubic ? 'cubic' : 'quadratic',
    points,
    from: points[0],
    to: points.at(-1),
    point: (t) => [value(X, t), value(Y, t)],
    length,
    breaks,
  }
}

/** SVG endpoint arc in centre form. Transform its two axes independently, including shear. */
export function arc(from, args, transform) {
  const [x, y] = from
  let [rx, ry, degrees, large, sweep, u, v] = args
  const first = transform(x, y),
    last = transform(u, v)
  if (!rx || !ry || (x === u && y === v)) return line(...first, ...last)
  const phi = (degrees * Math.PI) / 180,
    c = Math.cos(phi),
    s = Math.sin(phi)
  const a = (c * (x - u) + s * (y - v)) / 2,
    b = (c * (y - v) - s * (x - u)) / 2
  const fit = Math.max(1, Math.hypot(a / rx, b / ry))
  rx = Math.abs(rx) * fit
  ry = Math.abs(ry) * fit
  const px = a / rx,
    py = b / ry
  const factor = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, 1 / (px * px + py * py) - 1))
  const cx = factor * py,
    cy = -factor * px
  const start = Math.atan2(py - cy, px - cx)
  let delta = Math.atan2(-py - cy, -px - cx) - start
  if (sweep && delta < 0) delta += 2 * Math.PI
  if (!sweep && delta > 0) delta -= 2 * Math.PI
  const center = transform((x + u) / 2 + c * rx * cx - s * ry * cy, (y + v) / 2 + s * rx * cx + c * ry * cy)
  const X = transform(rx * c, rx * s),
    Y = transform(-ry * s, ry * c)
  const axis = (i, t) => center[i] + X[i] * Math.cos(t) + Y[i] * Math.sin(t)
  const speed = (i, t) => Y[i] * Math.cos(t) - X[i] * Math.sin(t)
  return {
    kind: 'ellipticalArc',
    args,
    from: first,
    to: last,
    center,
    X,
    Y,
    start,
    delta,
    point: (t) => [axis(0, start + t * delta), axis(1, start + t * delta)],
    length:
      Math.abs(delta) *
      integral((t) => {
        const angle = start + t * delta
        return Math.hypot(speed(0, angle), speed(1, angle))
      }),
  }
}

/** A CSS corner relative to its centre. No solver samples are needed for its length. */
export function quarter(index, rx, ry, shape) {
  const key = [index, rx, ry, shape].join(':')
  if (corners.has(key)) return corners.get(key)
  const k =
    { round: 1, bevel: 0, squircle: 2, scoop: -1, notch: -Infinity, square: Infinity }[shape] ??
    Number(shape.match(/^superellipse\((.*)\)$/)?.[1] ?? 1)
  const dx = [-1, 0, 1, 0][index],
    dy = [0, -1, 0, 1][index]
  const rotate = (a, b) => [rx * (dx * a - dy * b), ry * (dy * a + dx * b)]
  const from = rotate(1, 0),
    to = rotate(0, 1)
  // Parameterize each half by its shorter coordinate. This avoids singular
  // angular derivatives near the ends of square-like superellipses.
  const n = 2 ** Math.abs(k)
  const mid = 2 ** (-1 / n)
  const other = (x) => (n === Infinity ? 1 : (1 - x ** n) ** (1 / n))
  const half = (a, b) =>
    mid *
    integral((t) => {
      const x = t * mid
      return Math.hypot(a, b * (x / other(x)) ** (n - 1))
    })
  const length =
    !rx || !ry
      ? 0
      : n === 1
        ? Math.hypot(rx, ry)
        : n === 2 && rx === ry
          ? (Math.PI * rx) / 2
          : n === Infinity
            ? rx + ry
            : half(rx, ry) + half(ry, rx)
  const curve = {
    kind: k === 1 ? 'ellipticalArc' : 'superellipseArc',
    index,
    rx,
    ry,
    shape,
    from,
    to,
    length,
    point(t) {
      const x = 2 * mid * Math.min(t, 1 - t)
      const y = other(x)
      const a = t < 0.5 ? y : x,
        b = t < 0.5 ? x : y
      return k < 0 ? rotate(1 - b, 1 - a) : rotate(a, b)
    },
  }
  if (corners.size >= 64) corners.delete(corners.keys().next().value)
  corners.set(key, curve)
  return curve
}

const corners = new Map()

// Adaptive Gauss-Legendre integration of speed, independent of raster tolerance.
function integral(speed) {
  function estimate(a, b) {
    const h = (b - a) / 2,
      c = a + h
    const pair = (x) => speed(c - h * x) + speed(c + h * x)
    return h * (0.6521451548625461 * pair(0.3399810435848563) + 0.3478548451374538 * pair(0.8611363115940526))
  }
  function refine(a, b, sum, depth) {
    const m = (a + b) / 2,
      left = estimate(a, m),
      right = estimate(m, b)
    if (depth === 12 || Math.abs(sum - left - right) < 1e-6 || !Number.isFinite(sum)) return left + right
    return refine(a, m, left, depth + 1) + refine(m, b, right, depth + 1)
  }
  return refine(0, 1, estimate(0, 1), 0)
}

function stationary([, c, b, a]) {
  if (!a) return b ? [-c / (2 * b)] : []
  const disc = b * b - 3 * a * c
  if (disc < 0) return []
  const q = -b - (b < 0 ? -1 : 1) * Math.sqrt(disc)
  return q ? [q / (3 * a), c / q] : [0]
}

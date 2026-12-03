// Normalize an SVG path's d attribute at build time. Coordinates stay in SVG space.
function arcCubics(start, end, rx, ry, degrees, large, sweep) {
  rx = Math.abs(rx)
  ry = Math.abs(ry)
  if (start[0] === end[0] && start[1] === end[1]) return []
  if (!rx || !ry) return [['L', ...end]]
  const phi = (degrees * Math.PI) / 180,
    cos = Math.cos(phi),
    sin = Math.sin(phi)
  const dx = (start[0] - end[0]) / 2,
    dy = (start[1] - end[1]) / 2
  const x = cos * dx + sin * dy,
    y = -sin * dx + cos * dy
  const fit = Math.max(1, Math.hypot(x / rx, y / ry))
  rx *= fit
  ry *= fit
  const ux = x / rx,
    uy = y / ry,
    square = ux * ux + uy * uy
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (1 - square) / square))
  const cx = k * uy,
    cy = -k * ux
  const a = Math.atan2(uy - cy, ux - cx),
    b = Math.atan2(-uy - cy, -ux - cx)
  let delta = b - a
  if (sweep && delta < 0) delta += 2 * Math.PI
  if (!sweep && delta > 0) delta -= 2 * Math.PI
  const count = Math.ceil(Math.abs(delta) / (Math.PI / 2)),
    step = delta / count
  function map(u, v) {
    return [
      (start[0] + end[0]) / 2 + cos * rx * (u + cx) - sin * ry * (v + cy),
      (start[1] + end[1]) / 2 + sin * rx * (u + cx) + cos * ry * (v + cy),
    ]
  }
  return Array.from({ length: count }, (_, i) => {
    const t = a + i * step,
      to = t + step,
      h = (4 / 3) * Math.tan(step / 4)
    const p = [Math.cos(t), Math.sin(t)],
      q = [Math.cos(to), Math.sin(to)]
    return [
      'C',
      ...map(p[0] - h * p[1], p[1] + h * p[0]),
      ...map(q[0] + h * q[1], q[1] - h * q[0]),
      ...(i + 1 === count ? end : map(...q)),
    ]
  })
}

export function parsePathData(d) {
  const number = /[+-]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][+-]?\d+)?/y
  const paths = []
  let i = 0,
    command,
    type,
    path,
    control,
    point = [0, 0]
  function skip() {
    while (i < d.length && /[\s,]/.test(d[i])) i++
  }
  function take(flag = false) {
    skip()
    number.lastIndex = i
    const token = flag ? /^[01]/.exec(d.slice(i)) : number.exec(d)
    if (!token || !Number.isFinite(+token[0])) throw Error('Invalid SVG coordinate at ' + i)
    i += token[0].length
    return +token[0]
  }
  while (true) {
    skip()
    if (i === d.length) return paths
    if (/[a-zA-Z]/.test(d[i])) command = d[i++]
    if (!command) throw Error('Expected an SVG path command at ' + i)
    const op = command.toUpperCase(),
      relative = command !== op
    const x = () => take() + (relative ? point[0] : 0),
      y = () => take() + (relative ? point[1] : 0)
    const pair = () => [x(), y()]
    const reflected = () => [2 * point[0] - control[0], 2 * point[1] - control[1]]
    if (op === 'M') {
      point = pair()
      path = [['M', ...point]]
      paths.push(path)
      command = relative ? 'l' : 'L'
    } else {
      if (!paths.length) throw Error('SVG path must start with moveto')
      if (!path) {
        path = [['M', ...point]]
        paths.push(path)
      }
      if (op === 'Z') {
        point = path[0].slice(1)
        path.push(['Z'])
        path = null
        command = null
      } else if (['L', 'H', 'V'].includes(op)) {
        point = op === 'H' ? [x(), point[1]] : op === 'V' ? [point[0], y()] : pair()
        path.push(['L', ...point])
      } else if (op === 'Q' || op === 'T') {
        control = op === 'Q' ? pair() : type === 'Q' || type === 'T' ? reflected() : point
        point = pair()
        path.push(['Q', ...control, ...point])
      } else if (op === 'C' || op === 'S') {
        const first = op === 'C' ? pair() : type === 'C' || type === 'S' ? reflected() : point
        control = pair()
        point = pair()
        path.push(['C', ...first, ...control, ...point])
      } else if (op === 'A') {
        const rx = take(),
          ry = take(),
          rotate = take(),
          large = take(true),
          sweep = take(true),
          end = pair()
        path.push(...arcCubics(point, end, rx, ry, rotate, large, sweep))
        point = end
      } else throw Error('Unsupported SVG path command ' + op)
    }
    type = op
  }
}

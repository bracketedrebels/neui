import { SaxesParser } from 'saxes'
import svgpath from 'svgpath'

// Rebuild both representations from one allowlisted model. Never emit input markup.
export function vector(xml) {
  const records = [],
    stack = []
  let box
  const parser = new SaxesParser()
  parser.on('doctype', () => {
    throw Error('DOCTYPE is not supported')
  })
  parser.on('opentag', ({ name, attributes: a }) => {
    const parent = stack.at(-1)
    if (parent?.skip || ['title', 'desc', 'metadata'].includes(name)) {
      stack.push({ skip: true })
      return
    }
    if (!parent) {
      if (name !== 'svg') throw Error('Expected an SVG root')
      box = a.viewBox ? numbers(a.viewBox) : [0, 0, num(a.width), num(a.height)]
      if (box.length !== 4 || box[2] <= 0 || box[3] <= 0) throw Error('Invalid viewBox')
    } else if (name === 'svg') throw Error('Nested SVG is not supported')
    for (const key of ['clip-path', 'mask', 'filter', 'stroke-dasharray', 'vector-effect', 'style', 'class']) {
      if (a[key]) throw Error('Unsupported SVG attribute: ' + key)
    }
    const styles = { ...parent?.styles }
    for (const key of properties) if (a[key] && a[key] !== 'inherit') styles[key] = a[key]
    const transforms = [...(parent?.transforms ?? []), ...matrices(a.transform)]
    stack.push({ styles, transforms })
    if (name === 'svg' || name === 'g') return
    const path = asPath(name, a)
    const width = num(styles['stroke-width'] ?? 1)
    const cap = choice(styles['stroke-linecap'], ['butt', 'round', 'square'])
    const join = choice(styles['stroke-linejoin'], ['miter', 'round', 'bevel'])
    const rule = choice(styles['fill-rule'], ['nonzero', 'evenodd'])
    const fill = visible(styles.fill ?? 'black')
    const stroke = visible(styles.stroke ?? 'none') && width > 0
    if (fill || stroke)
      records.push({ path, transforms, fill, strokeWidth: stroke ? width : 0, cap, join, fillRule: rule })
  })
  parser.on('closetag', () => stack.pop())
  parser.write(xml).close()
  if (!box || !records.length) throw Error('Empty SVG')
  const [x, y, w, h] = box,
    size = Math.max(w, h)
  const offset = [1, 0, 0, 1, (size - w) / 2 - x, (size - h) / 2 - y]
  return build(
    size,
    records.map((r) => ({ ...r, transforms: [offset, ...r.transforms] })),
  )
}

export function simple(value) {
  const { path, size = 24, strokeWidth = 0, fillRule = 'nonzero' } = typeof value === 'string' ? { path: value } : value
  if (
    !Number.isFinite(size) ||
    size <= 0 ||
    !Number.isFinite(strokeWidth) ||
    strokeWidth < 0 ||
    !['evenodd', 'nonzero'].includes(fillRule)
  )
    throw Error('Invalid geometry')
  return build(size, [{ path, strokeWidth, fillRule, cap: 'round', join: 'round', fill: !strokeWidth, transforms: [] }])
}

const properties = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'fill-rule']
const methods = { M: 'moveTo', L: 'lineTo', C: 'bezierCurveTo', Q: 'quadraticCurveTo', Z: 'closePath' }
function build(size, records) {
  const parts = [],
    paths = []
  for (const { path, ...style } of records) {
    if (typeof path !== 'string' || !path.trim()) throw Error('Missing path')
    const data = svgpath(path)
    if (data.err) throw Error(data.err)
    const ops = []
    data
      .abs()
      .unshort()
      .unarc()
      .iterate(([cmd, ...args], _, x, y) => {
        if (!args.every(Number.isFinite)) throw Error('Invalid coordinates')
        if (cmd === 'H') ops.push(['lineTo', args[0], y])
        else if (cmd === 'V') ops.push(['lineTo', x, args[0]])
        else if (methods[cmd]) ops.push([methods[cmd], ...args])
        else throw Error('Unsupported path segment: ' + cmd)
      })
    parts.push({ ops, ...style })
    const { strokeWidth, fill, cap, join, fillRule, transforms } = style
    const attrs = []
    if (!fill) attrs.push('fill="none"')
    if (strokeWidth)
      attrs.push(
        'stroke="black" stroke-width="' + strokeWidth + '" stroke-linecap="' + cap + '" stroke-linejoin="' + join + '"',
      )
    if (fill) attrs.push('fill-rule="' + fillRule + '"')
    if (transforms.length)
      attrs.push('transform="' + transforms.map((m) => 'matrix(' + m.join(' ') + ')').join(' ') + '"')
    paths.push('<path ' + attrs.join(' ') + ' d="' + data.toString() + '"/>')
  }
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + ' ' + size + '">' + paths.join('') + '</svg>'
  return { geometry: { size, parts }, mask: 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")' }
}
function num(v = 0) {
  const n = Number(String(v).replace(/px$/, ''))
  if (!Number.isFinite(n)) throw Error('Invalid SVG number: ' + v)
  return n
}
function numbers(text) {
  return text
    .trim()
    .split(/[\s,]+/)
    .map(num)
}
function choice(v, allowed) {
  if (v === undefined) return allowed[0]
  if (!allowed.includes(v)) throw Error('Unsupported style: ' + v)
  return v
}
function visible(paint) {
  if (/^url\(/.test(paint)) throw Error('Paint servers are unsupported')
  return paint !== 'none' && paint !== 'transparent'
}
function asPath(name, a) {
  const x = num(a.x),
    y = num(a.y),
    w = num(a.width),
    h = num(a.height)
  switch (name) {
    case 'path':
      return a.d
    case 'line':
      return ['M', num(a.x1), num(a.y1), 'L', num(a.x2), num(a.y2)].join(' ')
    case 'polygon':
    case 'polyline':
      return 'M' + a.points + (name === 'polygon' ? 'Z' : '')
    case 'circle':
    case 'ellipse': {
      const cx = num(a.cx),
        cy = num(a.cy),
        rx = num(a.r ?? a.rx),
        ry = num(a.r ?? a.ry)
      return ['M', cx - rx, cy, 'a', rx, ry, 0, 1, 0, 2 * rx, 0, 'a', rx, ry, 0, 1, 0, -2 * rx, 0, 'Z'].join(' ')
    }
    case 'rect': {
      const rx = Math.min(w / 2, num(a.rx ?? a.ry)),
        ry = Math.min(h / 2, num(a.ry ?? a.rx))
      if (!rx || !ry) return ['M', x, y, 'h', w, 'v', h, 'h', -w, 'Z'].join(' ')
      const arc = ['a', rx, ry, 0, 0, 1]
      return [
        'M',
        x + rx,
        y,
        'h',
        w - 2 * rx,
        ...arc,
        rx,
        ry,
        'v',
        h - 2 * ry,
        ...arc,
        -rx,
        ry,
        'h',
        2 * rx - w,
        ...arc,
        -rx,
        -ry,
        'v',
        2 * ry - h,
        ...arc,
        rx,
        -ry,
        'Z',
      ].join(' ')
    }
    default:
      throw Error('Unsupported SVG element: ' + name)
  }
}
function matrices(text = '') {
  const list = []
  const rest = text.replace(/([a-zA-Z]+)\s*\(([^()]*)\)/g, (_, name, params) => {
    const args = numbers(params),
      [a, b, c] = args,
      n = args.length
    const angle = (a * Math.PI) / 180
    if (name === 'matrix' && n === 6) list.push(args)
    else if (name === 'translate' && n <= 2) list.push([1, 0, 0, 1, a, b ?? 0])
    else if (name === 'scale' && n <= 2) list.push([a, 0, 0, b ?? a, 0, 0])
    else if (name === 'rotate' && (n === 1 || n === 3)) {
      const cos = Math.cos(angle),
        sin = Math.sin(angle)
      if (n === 3) list.push([1, 0, 0, 1, b, c])
      list.push([cos, sin, -sin, cos, 0, 0])
      if (n === 3) list.push([1, 0, 0, 1, -b, -c])
    } else if (name === 'skewX' && n === 1) list.push([1, 0, Math.tan(angle), 1, 0, 0])
    else if (name === 'skewY' && n === 1) list.push([1, Math.tan(angle), 0, 1, 0, 0])
    else throw Error('Unsupported transform: ' + name)
    return ''
  })
  if (rest.replace(/[\s,]/g, '')) throw Error('Invalid SVG transform')
  return list
}

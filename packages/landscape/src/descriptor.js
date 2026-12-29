/** Snapshot CSS and DOM inputs before running synchronous geometry extensions. */
export function describe(element, read, modules = []) {
  const style = getComputedStyle(element)
  const { left, top, width, height } = element.getBoundingClientRect()
  const bounds = { left, top, width, height }
  const properties = {},
    markers = []
  for (const mod of modules) {
    if (!element.classList.contains(mod.marker)) continue
    markers.push(mod.marker)
    for (const key of mod.properties) properties[key] = style.getPropertyValue(key).trim()
  }
  const base = { element, bounds, properties, markers, writingMode: style.writingMode, direction: style.direction }
  const source = read('source')
  if (source === 'path' || (source === 'auto' && element instanceof SVGPathElement)) {
    const d = style.d?.match(/^path\("(.*)"\)$/)?.[1] || element.getAttribute('d') || ''
    let path = paths.get(element)
    if (path?.d !== d) {
      const commands = (d.match(/[MmLlHhVvCcSsQqTtAaZz][^MmLlHhVvCcSsQqTtAaZz]*/g) ?? []).map((part) =>
        Object.freeze({ command: part[0], args: part.slice(1) }),
      )
      path = { d, commands: Object.freeze(commands) }
      paths.set(element, path)
    }
    const matrix = element.getScreenCTM ? element.getScreenCTM() : { a: 1, b: 0, c: 0, d: 1, e: left, f: top }
    return { ...base, kind: 'path', commands: path.commands, matrix, stroke: stroke(style) }
  }
  if (source === 'text')
    return {
      ...base,
      kind: 'text',
      text: element.textContent,
      method: read('text-method'),
      fontSize: parseFloat(style.fontSize),
      letterSpacing: parseFloat(style.letterSpacing) || 0,
    }
  if (['ellipse', 'circle'].includes(element.localName)) return { ...base, kind: 'ellipse', stroke: stroke(style) }
  const widths = ['Top', 'Right', 'Bottom', 'Left'].map((side) => parseFloat(style['border' + side + 'Width']) || 0)
  const corners = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((side) => {
    const [x, y = x] = (style['border' + side + 'Radius'] || '0px').trim().split(/\s+(?![^()]*\))/)
    return { x, y, shape: style['corner' + side + 'Shape'] || 'round' }
  })
  return { ...base, kind: 'rectangle', widths, corners }
}

/** Retain the original path string on unchanged frames. */
export function pathData(shape) {
  const path = paths.get(shape.element)
  return shape.commands === path?.commands ? path.d : shape.commands.map((c) => c.command + c.args).join(' ')
}

const paths = new WeakMap()
function stroke(style) {
  return style.stroke === 'none' ? 0 : parseFloat(style.strokeWidth) || 0
}

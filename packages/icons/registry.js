import svgpath from 'svgpath'
import { crossfade } from './index.js'

export function compile({ icons = starter, presets = { default: { fallback: crossfade } } } = {}) {
  const geometry = {}
  const masks = {}
  const callbacks = new Map()
  const policies = []
  const add = (draw) => {
    if (typeof draw !== 'function') throw Error('A preset requires a draw function')
    if (!callbacks.has(draw)) callbacks.set(draw, 'draw' + callbacks.size)
    return callbacks.get(draw)
  }
  for (const [name, value] of Object.entries(icons)) {
    check(name)
    if (/^(?:to-|preset-|progress-|transition(?:-|$))/.test(name)) throw Error('Reserved icon name: ' + name)
    const {
      path,
      size = 24,
      strokeWidth = 0,
      fillRule = 'nonzero',
    } = typeof value === 'string' ? { path: value } : value
    if (
      typeof path !== 'string' ||
      !path.trim() ||
      !Number.isFinite(size) ||
      size <= 0 ||
      !Number.isFinite(strokeWidth) ||
      strokeWidth < 0 ||
      !['evenodd', 'nonzero'].includes(fillRule)
    )
      throw Error('Invalid geometry: ' + name)
    const data = svgpath(path)
    if (data.err) throw Error(name + ': ' + data.err)
    const ops = []
    data
      .abs()
      .unshort()
      .unarc()
      .iterate(([cmd, ...args], _, x, y) => {
        if (cmd === 'H') ops.push(['lineTo', args[0], y])
        else if (cmd === 'V') ops.push(['lineTo', x, args[0]])
        else if (methods[cmd] && args.every(Number.isFinite)) ops.push([methods[cmd], ...args])
        else throw Error('Unsupported path segment: ' + cmd)
      })
    geometry[name] = { ops, size, strokeWidth, fillRule }
    const style = strokeWidth
      ? 'fill="none" stroke="black" stroke-width="' + strokeWidth + '" stroke-linecap="round" stroke-linejoin="round"'
      : 'fill-rule="' + fillRule + '"'
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
      size +
      ' ' +
      size +
      '"><path ' +
      style +
      ' d="' +
      data.toString() +
      '"/></svg>'
    masks[name] = 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")'
  }
  if (!Object.hasOwn(presets, 'default')) throw Error('A default preset is required')
  for (const [name, { fallback, pairs = [] }] of Object.entries(presets)) {
    check(name)
    if (name === 'none') throw Error('Reserved preset: none')
    const entries = new Map()
    for (const { from, to, draw } of pairs) {
      const key = from + ':' + to
      if (!Object.hasOwn(icons, from) || !Object.hasOwn(icons, to) || entries.has(key))
        throw Error('Unknown or duplicate pair: ' + key)
      entries.set(key, '{draw:' + add(draw) + '}')
    }
    for (const { from, to, draw, reversible = true } of pairs) {
      const key = to + ':' + from
      if (reversible && !entries.has(key)) entries.set(key, '{draw:' + add(draw) + ',inverse:true}')
    }
    const body = [...entries].map(([key, v]) => JSON.stringify(key) + ':' + v).join(',')
    policies.push(JSON.stringify(name) + ':{fallback:' + add(fallback) + ',pairs:{' + body + '}}')
  }
  const functions = [...callbacks].map(([fn, id]) => {
    const source = Function.prototype.toString.call(fn)
    if (source.includes('[native code]') || /^(async\b|function\s*\*)/.test(source))
      throw Error('Expected a portable synchronous draw function')
    return 'const ' + id + '=(' + source + ');'
  })
  return {
    masks,
    names: Object.keys(presets),
    source: [
      ...functions,
      'export const icons=' + JSON.stringify(geometry) + ';',
      'export const presets={' + policies.join(',') + '};',
    ].join('\n'),
  }
}

const methods = { M: 'moveTo', L: 'lineTo', C: 'bezierCurveTo', Q: 'quadraticCurveTo', Z: 'closePath' }
const starter = {
  menu: { path: 'M4 6H20M4 12H20M4 18H20', strokeWidth: 2 },
  close: { path: 'M5 5L19 19M19 5L5 19', strokeWidth: 2 },
}
function check(name) {
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name) || name in Object.prototype) throw Error('Invalid name: ' + name)
}

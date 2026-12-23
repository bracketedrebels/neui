import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { simple, vector } from './vector.js'
import { crossfade } from './index.js'

export function compile(
  { icons = starter, presets = { default: { fallback: crossfade } } } = {},
  root = process.cwd(),
) {
  const geometry = {}
  const masks = {}
  const files = []
  for (const [name, value] of Object.entries(icons)) {
    check(name)
    if (/^(?:to-|preset-|progress-|transition(?:-|$))/.test(name)) throw Error('Reserved icon name: ' + name)
    try {
      let result
      if (typeof value === 'object' && value.file) {
        const path = resolve(root, value.file)
        files.push(path)
        result = vector(readFileSync(path, 'utf8'))
      } else if (typeof value === 'object' && 'svg' in value) result = vector(value.svg)
      else result = simple(value)
      geometry[name] = result.geometry
      masks[name] = result.mask
    } catch (error) {
      throw Error(name + ': ' + error.message, { cause: error })
    }
  }
  if (!Object.hasOwn(presets, 'default')) throw Error('A default preset is required')
  for (const [name, { fallback, pairs = [] }] of Object.entries(presets)) {
    check(name)
    if (name === 'none') throw Error('Reserved preset: none')
    if (typeof fallback !== 'function') throw Error('A preset requires a draw function')
    const seen = new Set()
    for (const { from, to, draw } of pairs) {
      const key = from + ':' + to
      if (!Object.hasOwn(geometry, from) || !Object.hasOwn(geometry, to) || seen.has(key))
        throw Error('Unknown or duplicate pair: ' + key)
      if (typeof draw !== 'function') throw Error('Invalid callback for ' + key)
      seen.add(key)
    }
  }
  const sourceFor = (used) => serialize(geometry, presets, used)
  return {
    masks,
    names: Object.keys(presets),
    files,
    sourceFor,
    get source() {
      return sourceFor()
    },
  }
}

function serialize(geometry, presets, used) {
  const callbacks = new Map()
  const policies = []
  const add = (draw) => {
    if (typeof draw !== 'function') throw Error('A preset requires a draw function')
    if (!callbacks.has(draw)) callbacks.set(draw, 'draw' + callbacks.size)
    return callbacks.get(draw)
  }
  const selected = used ? Object.fromEntries(Object.entries(geometry).filter(([key]) => used.icons.has(key))) : geometry
  for (const [name, { fallback, pairs = [] }] of Object.entries(presets)) {
    if (used && name !== 'default' && !used.presets.has(name)) continue
    const entries = new Map()
    const kept = pairs.filter(({ from, to }) => Object.hasOwn(selected, from) && Object.hasOwn(selected, to))
    for (const { from, to, draw } of kept) entries.set(from + ':' + to, '{draw:' + add(draw) + '}')
    for (const { from, to, draw, reversible = true } of kept) {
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
  return [
    ...functions,
    'export const icons=' + JSON.stringify(selected) + ';',
    'export const presets={' + policies.join(',') + '};',
  ].join('\n')
}

const starter = {
  menu: { path: 'M4 6H20M4 12H20M4 18H20', strokeWidth: 2 },
  close: { path: 'M5 5L19 19M19 5L5 19', strokeWidth: 2 },
}
function check(name) {
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name) || name in Object.prototype) throw Error('Invalid name: ' + name)
}

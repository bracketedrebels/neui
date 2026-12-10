import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createInstance } from 'i18next'
import { isSource } from './config.js'
import { createProject, fail, visitSource } from './project.js'
import { reactKey } from './react.js'

async function catalogs(config) {
  const files = new Map()
  const resolver = createInstance()
  await resolver.init({ resources: {}, lng: 'en', fallbackLng: false, keySeparator: false,
    nsSeparator: config.nsSeparator, defaultNS: config.defaultNS })
  function collect(node, entry) {
    const t = resolver.getFixedT(null, entry.ns ?? config.defaultNS, entry.prefix)
    const { usedKey: key, usedNS: ns } = t(entry.key, { returnDetails: true })
    const { value } = entry
    if (!key || !ns || /[\\/\0]/.test(ns) || ns === '.' || ns === '..') fail(node, 'Invalid catalog key or namespace.')
    if (ns !== config.defaultNS && !config.output.includes('{ns}')) fail(node, 'Add {ns} to output for multiple namespaces.')
    const path = config.output.replaceAll('{ns}', () => ns)
    if (!files.has(path)) files.set(path, new Map())
    const entries = files.get(path)
    if (value !== undefined && entries.get(key) !== undefined && entries.get(key) !== value) fail(node, `Conflicting default values for ${key}.`)
    if (!entries.has(key) || value !== undefined) entries.set(key, value)
  }
  const project = createProject(config)
  const checker = project.getTypeChecker()
  for (const source of project.getSourceFiles()) {
    if (!isSource(config, source.fileName)) continue
    if (source.parseDiagnostics.length) fail(source, 'Fix TypeScript syntax errors before extracting keys.')
    visitSource(source, checker, config, (node, key) => collect(node, { key }), config.scanReactI18next && (node => {
      const entry = reactKey(node, checker, config)
      if (entry) collect(node, entry)
    }))
  }
  return files
}

export async function extract(config) {
  const files = await catalogs(config)
  const locks = [], pending = []
  let added = 0
  try {
    for (const path of [...files.keys()].sort()) {
      mkdirSync(dirname(path), { recursive: true })
      const lock = path + '.neui-lock'
      closeSync(openSync(lock, 'wx'))
      locks.push(lock)
      const data = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {}
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(`Expected a JSON object in ${path}`)
      let changed = false
      for (const [key, value] of [...files.get(path)].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
        if (Object.hasOwn(data, key)) continue
        Object.defineProperty(data, key, { value: value ?? key, enumerable: true })
        changed = true
        added++
      }
      if (changed) {
        const temp = path + '.' + randomUUID() + '.tmp'
        pending.push({ path, temp })
        writeFileSync(temp, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
      }
    }
    for (const { path, temp } of pending) renameSync(temp, path)
  } finally {
    for (const { temp } of pending) rmSync(temp, { force: true })
    for (const lock of locks) rmSync(lock, { force: true })
  }
  return added
}

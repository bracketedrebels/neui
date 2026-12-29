import { execFileSync } from 'node:child_process'
import { install, list, readme } from './install.js'
import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { createRequire } from 'node:module'
import postcss from 'postcss'
import { app, importLine, owned, read, vite } from './config.js'
import { setupTypes } from './typescript.js'

const viteFiles = dir => readdirSync(dir).filter(name => /^vite\.config\.(?:[cm]?[jt]s)$/.test(name)).map(name => join(dir, name))

function setupVite(manifest, operations, edits, manual) {
  if (!operations.length) return
  const paths = new Set()
  for (const script of Object.values(manifest.scripts ?? {})) {
    if (!/\bvite\b/.test(script)) continue
    for (const m of script.matchAll(/(?:--config|-c)(?:=|\s+)(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))/g)) paths.add(resolve(m[1] ?? m[2] ?? m[3]))
  }
  if (!paths.size) {
    for (let dir = app; ; dir = dirname(dir)) {
      for (const path of viteFiles(dir)) paths.add(path)
      if (paths.size || dirname(dir) === dir) break
    }
  }
  const [path = join(app, 'vite.config.mjs')] = paths
  const lines = operations.map(op => importLine(op)).join('\n')
  const calls = operations.map(op => op.local + '()').join(', ')
  if (!manifest.workspaces && paths.size <= 1 && existsSync(dirname(path)) && owned(path) && !/\.c[jt]s$/.test(path)) {
    const source = existsSync(path) ? read(path) : 'export default {}\n'
    const result = operations.reduce((text, op) => text === undefined ? undefined : vite(text, op), source)
    if (result !== undefined) {
      if (result !== source) edits.set(path, result)
      return
    }
  }
  manual.push(([...paths].join(' / ') || path) + '\n' + lines + '\nAdd to the application’s plugins array: ' + calls)
}

function* stylesheets(dir) {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, item.name)
    if (item.isDirectory()) {
      if (!item.name.startsWith('.') && !['node_modules', 'dist', 'build', 'coverage', 'storybook-static'].includes(item.name) &&
          !existsSync(join(path, 'package.json'))) yield* stylesheets(path)
    } else if (item.name.endsWith('.css') && owned(path)) yield path
  }
}

function setupCss(operations, shared, edits, manual) {
  const imports = operations.map(op => {
    if (!op.generated) return op.import
    const path = join(app, op.generated)
    if (!owned(path)) throw Error('Unsafe generated stylesheet path: ' + path)
    if (!existsSync(path)) {
      const seed = createRequire(join(app, 'package.json')).resolve(op.import)
      edits.set(path, read(seed))
    }
    return './' + op.generated
  })
  if (!imports.length) return
  const candidates = []
  for (const file of shared ? [] : stylesheets(app)) {
    const source = read(file)
    if (!source.includes('tailwindcss')) continue
    let css
    try { css = postcss.parse(source, { from: file }) } catch { continue }
    const rules = css.nodes.filter(n => n.type === 'atrule' && n.name === 'import')
    const module = rule => /^(?:url\(\s*)?["']([^"']+)["']/.exec(rule.params)?.[1]
    const tailwind = rules.find(r => module(r) === 'tailwindcss')
    if (tailwind) candidates.push({ file, css, rules, tailwind, module })
  }
  if (candidates.length !== 1) {
    manual.push((candidates.map(c => c.file).join(' / ') || 'Application Tailwind v4 stylesheet') +
      ': after @import "tailwindcss"; add\n' + imports.map(i => '@import "' + i + '";').join('\n'))
    return
  }
  const { file, css, rules, tailwind, module } = candidates[0]
  const local = imports.map(id => {
    if (!id.startsWith('./')) return id
    const path = relative(dirname(file), join(app, id)).split(sep).join('/')
    return path.startsWith('.') ? path : './' + path
  })
  const missing = local.filter(i => !rules.some(r => module(r) === i))
  for (const id of missing.reverse()) tailwind.cloneAfter({ params: '"' + id + '"', raws: { before: '\n' } })
  if (missing.length) edits.set(file, css.toString())
}

function printReadme(markdown) {
  const { stdout, env } = process
  if (!stdout.isTTY) return stdout.write(markdown)

  const require = createRequire(import.meta.url)
  const manifest = require.resolve('@marttinn/mdpreview/package.json')
  const renderer = resolve(dirname(manifest), require(manifest).bin.mdpreview)
  const color = !env.NO_COLOR && env.TERM !== 'dumb'
  execFileSync(process.execPath, [
    renderer, '--big=off', '--images=off', '--width', String(stdout.columns || 80),
    color ? '--color' : '--no-color',
  ], { input: markdown, stdio: ['pipe', 'inherit', 'inherit'] })
}

async function main() {
  const [command, ...args] = process.argv.slice(2)
  const usage = 'Usage: neuicli list | neuicli readme <name> | neuicli add <name>[@version|@latest] [...]'
  if (command === '--help' || command === '-h' || (command === 'add' && args[0] === '--help')) {
    return console.log(usage)
  }
  if (command === 'list' && !args.length) return console.log((await list()).join('\n'))
  if (command === 'readme' && args.length === 1) return printReadme(await readme(args[0]))
  if (command !== 'add' || !args.length) throw Error(usage)
  if (!existsSync('package.json') || !owned('package.json')) throw Error('Run this command in the application folder containing its package.json.')
  const manifest = JSON.parse(read('package.json'))
  const specs = install(args, manifest)
  const edits = new Map(), manual = []
  setupVite(manifest, specs.flatMap(s => s.vite ?? []), edits, manual)
  setupCss(specs.flatMap(s => s.tailwind ?? []), manifest.workspaces, edits, manual)
  for (const spec of specs) {
    if (spec.typescript) setupTypes(spec.typescript, manifest.workspaces, edits, manual)
  }
  for (const [file, source] of edits) { writeFileSync(file, source); console.log('Updated', file) }
  for (const message of manual) console.warn('Manual setup:', message)
}

await main()

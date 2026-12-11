#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import postcss from 'postcss'
import { app, factories, importLine, owned, read, vite } from './config.js'
import { setupTypes } from './typescript.js'

const viteFiles = dir => readdirSync(dir).filter(name => /^vite\.config\.(?:[cm]?[jt]s)$/.test(name)).map(name => join(dir, name))

function setupVite(manifest, names, edits, manual) {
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
  const lines = names.map(name => importLine(name)).join('\n')
  const calls = names.map(name => factories[name] + '()').join(', ')
  if (paths.size <= 1 && existsSync(dirname(path)) && owned(path) && !/\.c[js]s$|\.cts$|\.cjs$/.test(path)) {
    const source = existsSync(path) ? read(path) : 'export default {}\n'
    const result = vite(source, names)
    if (result !== undefined) {
      if (result !== source) edits.set(path, result)
      return
    }
  }
  manual.push([...paths].join(' / ') + '\n' + lines + '\nAdd to the application’s plugins array: ' + calls)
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

function setupCss(names, edits, manual) {
  const imports = names.filter(n => n !== 'i18n').map(n => '@neui-tools/' + n + '/tailwind.css')
  if (!imports.length) return
  const candidates = []
  for (const file of stylesheets(app)) {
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
  const missing = imports.filter(i => !rules.some(r => module(r) === i))
  for (const id of missing.reverse()) tailwind.cloneAfter({ params: '"' + id + '"', raws: { before: '\n' } })
  if (missing.length) edits.set(file, css.toString())
}

function main() {
  const [command, ...args] = process.argv.slice(2)
  if (command !== 'add' || !args.length || args.some(n => !Object.hasOwn(factories, n))) {
    throw Error('Usage: npx @neui-tools/cli add <i18n|leaving|landscape> [...]')
  }
  if (!existsSync('package.json') || !owned('package.json')) throw Error('Run this command in the application folder containing its package.json.')
  const manifest = JSON.parse(read('package.json'))
  const names = [...new Set(args)]
  const edits = new Map(), manual = []
  if (manifest.workspaces) {
    manual.push('Workspace root: run the command in the application directory, or apply these shared configuration edits manually.')
    manual.push(names.map(n => importLine(n)).join('\n') + '\nplugins: [' + names.map(n => factories[n] + '()').join(', ') + ']')
    if (names.includes('i18n')) manual.push('Application declaration: /// <reference types="@neui-tools/i18n/globals" />\ncompilerOptions.plugins: add {"name":"@neui-tools/i18n/tsserver"}')
    for (const n of names.filter(n => n !== 'i18n')) manual.push('Tailwind stylesheet: @import "@neui-tools/' + n + '/tailwind.css";')
  } else {
    setupVite(manifest, names, edits, manual)
    setupCss(names, edits, manual)
    if (names.includes('i18n')) setupTypes(edits, manual)
  }
  const dependencies = { ...manifest.dependencies, ...manifest.devDependencies, ...manifest.optionalDependencies }
  const npm = args => process.env.npm_execpath && /npm-cli\.js$/.test(process.env.npm_execpath)
    ? execFileSync(process.execPath, [process.env.npm_execpath, ...args], { stdio: 'inherit' })
    : execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, { stdio: 'inherit', shell: process.platform === 'win32' })
  const missing = names.filter(n => !Object.hasOwn(dependencies, '@neui-tools/' + n))
  for (const dev of [false, true]) {
    const group = missing.filter(n => (n === 'i18n') === dev)
    if (group.length) npm(['install', dev ? '--save-dev' : '--save-prod', ...group.map(n => '@neui-tools/' + n)])
  }
  if (!missing.length) npm(['install'])
  for (const [file, source] of edits) { writeFileSync(file, source); console.log('Updated', file) }
  for (const message of manual) console.warn('Manual setup:', message)
}

try { main() } catch (error) { console.error(error.message); process.exitCode = 1 }

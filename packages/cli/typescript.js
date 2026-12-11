import { existsSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import ts from 'typescript'
import { append, owned, property, read } from './config.js'

const service = '@neui-tools/i18n/tsserver'
const marker = '@neui-tools/i18n/globals'
const reference = '/// <reference types="' + marker + '" />'
const plugin = JSON.stringify({ name: service })

export function setupTypes(edits, manual) {
  const settings = existsSync('neui-i18n.json') ? JSON.parse(read('neui-i18n.json')) : {}
  const path = settings.tsconfig ?? (existsSync('tsconfig.app.json') ? 'tsconfig.app.json' : 'tsconfig.json')
  const src = resolve(settings.src ?? 'src')
  const instructions = () => manual.push(path + ': include a declaration file containing ' + reference +
    ' and add ' + plugin + ' to compilerOptions.plugins.')
  if (!existsSync(path) || !owned(path)) return instructions()
  const source = read(path)
  const file = ts.parseJsonText(path, source)
  const object = file.statements[0]?.expression
  if (file.parseDiagnostics.length || !object || !ts.isObjectLiteralExpression(object)) return instructions()
  const parsed = ts.getParsedCommandLineOfConfigFile(resolve(path), {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic() {} })
  if (!parsed) return instructions()
  if (!parsed.options.plugins?.some(p => p.name === service)) {
    const options = property(object, 'compilerOptions')
    const plugins = options && property(options, 'plugins')
    if (plugins && ts.isArrayLiteralExpression(plugins)) edits.set(path, append(source, plugins, [plugin]))
    else {
      const field = '"plugins": ' + JSON.stringify([...(parsed.options.plugins ?? []), { name: service }])
      edits.set(path, options ? append(source, options, [field]) : append(source, object, ['"compilerOptions": {' + field + '}']))
    }
  }
  if (path !== 'tsconfig.json' && !settings.tsconfig) {
    if (existsSync('neui-i18n.json') && !owned('neui-i18n.json')) manual.push('neui-i18n.json: set "tsconfig" to ' + JSON.stringify(path))
    else edits.set('neui-i18n.json', JSON.stringify({ ...settings, tsconfig: path }, null, 2) + '\n')
  }
  if (settings.tag && settings.tag !== 'tr') {
    manual.push('For your custom tag, include the declaration printed by npx neui-i18n types in ' + path + '.')
    return
  }
  const declarations = parsed.fileNames.filter(f => f.endsWith('.d.ts') && owned(f))
  if (parsed.options.types?.includes(marker) || declarations.some(f => {
    const info = ts.preProcessFile(read(f))
    return [...info.typeReferenceDirectives, ...info.importedFiles].some(ref => ref.fileName === marker)
  })) return
  const declaration = declarations.find(f => f.endsWith(sep + 'vite-env.d.ts')) ?? declarations[0]
  if (declaration) {
    edits.set(declaration, reference + '\n' + read(declaration))
    return
  }
  const modules = parsed.fileNames.filter(f => f.startsWith(src + sep) && /\.tsx?$/.test(f) && owned(f))
  const entry = modules.find(f => /[/\\]main\.tsx?$/.test(f)) ?? modules[0]
  if (!entry) return instructions()
  // A triple-slash directive also works in a script without changing its module scope.
  const text = read(entry)
  if (!ts.preProcessFile(text).typeReferenceDirectives.some(r => r.fileName === marker)) {
    edits.set(entry, reference + '\n' + text)
  }
}

import { existsSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import ts from 'typescript'
import { append, owned, property, read } from './config.js'

export function setupTypes(operation, shared, edits, manual) {
  const { contentMapper, plugin: service, reference: marker, settings: config } = operation
  const reference = marker && '/// <reference types="' + marker + '" />'
  const plugin = JSON.stringify({ name: service })
  const settings = config && existsSync(config.file) ? JSON.parse(edits.get(config.file) ?? read(config.file)) : {}
  const project = config && settings[config.projectKey]
  const path = project ?? (existsSync('tsconfig.app.json') ? 'tsconfig.app.json' : 'tsconfig.json')
  const src = resolve((config && settings[config.sourceKey]) ?? 'src')
  const condition = config?.referenceWhen
  const custom = condition && settings[condition.key] !== undefined && settings[condition.key] !== condition.equals
  const instructions = () => {
    if (contentMapper) manual.push(path + ': add ' + JSON.stringify({ package: contentMapper }) + ' to contentMappers.')
    if (service) manual.push(path + ': add ' + plugin + ' to compilerOptions.plugins.')
    if (marker) manual.push(path + ': ' + (custom ? condition.otherwise : 'include a declaration file containing ' + reference))
  }
  if (config && !project && path !== 'tsconfig.json') {
    if (shared || !owned(config.file)) manual.push(config.file + ': set ' + config.projectKey + ' to ' + JSON.stringify(path))
    else edits.set(config.file, JSON.stringify({ ...settings, [config.projectKey]: path }, null, 2) + '\n')
  }
  if (shared || !existsSync(path) || !owned(path)) return instructions()
  const source = edits.get(path) ?? read(path)
  const file = ts.parseJsonText(path, source)
  const object = file.statements[0]?.expression
  if (file.parseDiagnostics.length || !object || !ts.isObjectLiteralExpression(object)) return instructions()
  if (contentMapper) {
    const entry = JSON.stringify({ package: contentMapper })
    const mappers = property(object, 'contentMappers')
    if (mappers && !ts.isArrayLiteralExpression(mappers)) return instructions()
    if (mappers?.elements.some(item => ts.isObjectLiteralExpression(item) &&
        property(item, 'package')?.text === contentMapper)) return
    if (!mappers && property(object, 'extends')) return instructions()
    edits.set(path, mappers ? append(source, mappers, [entry]) : append(source, object, ['"contentMappers": [' + entry + ']']))
    return
  }
  const parsed = ts.getParsedCommandLineOfConfigFile(resolve(path), {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic() {} })
  if (!parsed || parsed.errors.length) return instructions()
  if (service && !parsed.options.plugins?.some(p => p.name === service)) {
    const options = property(object, 'compilerOptions')
    const plugins = options && property(options, 'plugins')
    if (plugins && ts.isArrayLiteralExpression(plugins)) edits.set(path, append(source, plugins, [plugin]))
    else {
      const field = '"plugins": ' + JSON.stringify([...(parsed.options.plugins ?? []), { name: service }])
      edits.set(path, options ? append(source, options, [field]) : append(source, object, ['"compilerOptions": {' + field + '}']))
    }
  }
  if (!marker) return
  if (custom) {
    manual.push(path + ': ' + condition.otherwise)
    return
  }
  const declarations = parsed.fileNames.filter(f => f.endsWith('.d.ts') && owned(f))
  if (parsed.options.types?.includes(marker) || declarations.some(f => {
    const info = ts.preProcessFile(edits.get(f) ?? read(f))
    return [...info.typeReferenceDirectives, ...info.importedFiles].some(ref => ref.fileName === marker)
  })) return
  const declaration = declarations.find(f => f.endsWith(sep + 'vite-env.d.ts')) ?? declarations[0]
  if (declaration) {
    edits.set(declaration, reference + '\n' + (edits.get(declaration) ?? read(declaration)))
    return
  }
  const modules = parsed.fileNames.filter(f => f.startsWith(src + sep) && /\.tsx?$/.test(f) && owned(f))
  const entry = modules.find(f => /[/\\]main\.tsx?$/.test(f)) ?? modules[0]
  if (!entry) return instructions()
  // A triple-slash directive also works in a script without changing its module scope.
  const text = edits.get(entry) ?? read(entry)
  if (!ts.preProcessFile(text).typeReferenceDirectives.some(r => r.fileName === marker)) {
    edits.set(entry, reference + '\n' + text)
  }
}

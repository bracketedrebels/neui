import { existsSync, readFileSync, realpathSync, lstatSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import ts from 'typescript'

export const read = path => readFileSync(path, 'utf8')
export const app = realpathSync('.')
export function owned(path) {
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (stat && (!stat.isFile() || stat.nlink !== 1)) return false
  const target = existsSync(path) ? realpathSync(path) : join(realpathSync(dirname(path)), path.split(sep).at(-1))
  const rel = relative(app, target)
  return rel && rel !== '..' && !rel.startsWith('..' + sep) && resolve(path) === target && !rel.split(sep).includes('node_modules')
}

export function property(object, name) {
  return object.properties.find(item => item.name?.text === name)?.initializer
}

// Insert after the last item, ahead of any trailing comma or comment.
export function append(source, container, values) {
  const items = container.elements ?? container.properties
  const offset = items.at(-1)?.end ?? items.pos
  return source.slice(0, offset) + (items.length ? ', ' : '') + values.join(', ') + source.slice(offset)
}

export function vite(source, names) {
  const file = ts.createSourceFile('vite.config.ts', source, ts.ScriptTarget.Latest, true)
  let config = file.statements.find(ts.isExportAssignment)?.expression
  if (config && ts.isCallExpression(config) && config.expression.getText() === 'defineConfig') config = config.arguments[0]
  if (file.parseDiagnostics.length || !config || !ts.isObjectLiteralExpression(config) ||
      config.properties.some(p => ts.isSpreadAssignment(p) || p.name && ts.isComputedPropertyName(p.name))) return
  const plugins = property(config, 'plugins')
  if (config.properties.some(p => p.name?.text === 'plugins') && (!plugins || !ts.isArrayLiteralExpression(plugins))) return
  const calls = [], imports = []
  for (const name of names) {
    const module = '@neui-tools/' + name + '/vite'
    const factory = factories[name]
    const declarations = file.statements.filter(s => ts.isImportDeclaration(s) && s.moduleSpecifier.text === module)
    const clause = declarations[0]?.importClause
    const named = clause?.namedBindings?.elements?.find(e => !e.isTypeOnly && (e.propertyName ?? e.name).text === factory)
    let local = named?.name.text ?? (name === 'i18n' ? clause?.name?.text : undefined)
    if (declarations.length && (!local || clause?.isTypeOnly || declarations.length !== 1)) return
    if (!local) {
      local = factory
      while (new RegExp('\\b' + local + '\\b').test(source)) local += 'Plugin'
      imports.push(importLine(name, local))
    }
    if (!plugins?.elements.some(e => ts.isCallExpression(e) && e.expression.getText() === local)) calls.push(local + '()')
  }
  if (!calls.length) return source
  const updated = plugins ? append(source, plugins, calls) : append(source, config, ['plugins: [' + calls.join(', ') + ']'])
  return imports.length ? imports.join('\n') + '\n' + updated : updated
}

export const factories = { i18n: 'neuiI18n', leaving: 'neuiLeaving', landscape: 'neuiLandscape' }
export function importLine(name, local = factories[name]) {
  const named = factories[name] + (local === factories[name] ? '' : ' as ' + local)
  return 'import ' + (name === 'i18n' ? local : '{ ' + named + ' }') + " from '@neui-tools/" + name + "/vite'"
}

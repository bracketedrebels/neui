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

export function vite(source, operation) {
  const file = ts.createSourceFile('vite.config.ts', source, ts.ScriptTarget.Latest, true)
  let config = file.statements.find(ts.isExportAssignment)?.expression
  if (config && ts.isCallExpression(config) && config.expression.getText() === 'defineConfig') config = config.arguments[0]
  if (file.parseDiagnostics.length || !config || !ts.isObjectLiteralExpression(config) ||
      config.properties.some(p => ts.isSpreadAssignment(p) || p.name && ts.isComputedPropertyName(p.name))) return
  const plugins = property(config, 'plugins')
  if (config.properties.some(p => p.name?.text === 'plugins') && (!plugins || !ts.isArrayLiteralExpression(plugins))) return
  const declarations = file.statements.filter(s => ts.isImportDeclaration(s) && s.moduleSpecifier.text === operation.from)
  const clause = declarations[0]?.importClause
  const named = clause?.namedBindings?.elements?.find(e => !e.isTypeOnly && (e.propertyName ?? e.name).text === operation.export)
  let local = named?.name.text ?? (operation.export === 'default' ? clause?.name?.text : undefined)
  if (declarations.length && (!local || clause?.isTypeOnly || declarations.length !== 1)) return
  let prefix = ''
  if (!local) {
    local = operation.local
    while (source.includes(local)) local += 'Plugin'
    prefix = importLine(operation, local) + '\n'
  }
  if (plugins?.elements.some(e => ts.isCallExpression(e) && e.expression.getText() === local)) return source
  const call = local + '()'
  return prefix + (plugins ? append(source, plugins, [call]) : append(source, config, ['plugins: [' + call + ']']))
}

export function importLine(operation, local = operation.local) {
  const named = operation.export + (local === operation.export ? '' : ' as ' + local)
  return 'import ' + (operation.export === 'default' ? local : '{ ' + named + ' }') + " from '" + operation.from + "'"
}

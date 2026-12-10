import { dirname, resolve } from 'node:path'
import ts from 'typescript'
import { isGlobalMarker, markerProblem } from './marker.js'

export function createProject(config, overlay) {
  const read = ts.readConfigFile(config.tsconfig, ts.sys.readFile)
  const parsed = ts.parseJsonConfigFileContent(read.config ?? {}, ts.sys, dirname(config.tsconfig), {}, config.tsconfig)
  const errors = [read.error, ...parsed.errors].filter(Boolean)
  if (errors.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(errors, {
    getCurrentDirectory: ts.sys.getCurrentDirectory, getCanonicalFileName: name => name, getNewLine: () => '\n',
  }))
  const host = ts.createCompilerHost(parsed.options, true)
  if (overlay) {
    const readFile = host.readFile
    host.readFile = file => resolve(file) === overlay.file ? overlay.code : readFile(file)
  }
  const sources = ts.sys.readDirectory(config.src, ['.ts', '.tsx', '.mts', '.cts'], ['**/node_modules/**'])
  const roots = [...new Set([...parsed.fileNames, ...sources.filter(file => !/\.d\.[cm]?ts$/i.test(file))])]
  return ts.createProgram(roots, parsed.options, host)
}

export function fail(node, message, position = node.getStart()) {
  const source = node.getSourceFile()
  const { line, character } = source.getLineAndCharacterOfPosition(position)
  throw new Error(`${source.fileName}:${line + 1}:${character + 1}: ${message}`)
}

function isOurTag(tag, checker, name) {
  if (!ts.isIdentifier(tag) || tag.text !== name) return false
  const symbol = checker.getSymbolAtLocation(tag)
  if (!symbol) fail(tag, `Unresolved ${name}. Include the @neui-tools/i18n marker declaration in your tsconfig.`)
  return isGlobalMarker(ts, checker, tag, symbol)
}

export function visitSource(source, checker, config, onMarker, onCall) {
  function visit(node) {
    if (ts.isTaggedTemplateExpression(node) && isOurTag(node.tag, checker, config.tag)) {
      const problem = markerProblem(ts, node.template)
      if (problem) fail(node, problem.message, problem.start)
      onMarker(node, node.template.text)
    } else if (onCall && ts.isCallExpression(node)) {
      onCall(node)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
}

import { isAlias, isMap, isScalar, isSeq, parseDocument, visit } from 'yaml'
import type { Document } from 'yaml'
import { prepare } from './index.js'
import type { SchemaIssue } from './index.js'

/** Turns a single YAML document into a literal shared by the mapper and Vite. */
export function convert(source: string) {
  const document = parseDocument(source, { uniqueKeys: true, prettyErrors: false })
  const errors = [...document.errors, ...document.warnings]
  if (errors.length) {
    return { diagnostics: errors.map(error => diagnostic(error.message, error.pos[0], error.pos[1])) }
  }
  const diagnostics = validateYaml(document)
  if (diagnostics.length) return { diagnostics }
  try {
    const input: unknown = document.toJS({ maxAliasCount: 0 })
    const result = prepare(input)
    if ('schema' in result) return { literal: literal(result.schema) }
    return { diagnostics: result.issues.map(issue => locate(document, issue)) }
  } catch (error) {
    return { diagnostics: [diagnostic(error instanceof Error ? error.message : String(error), 0, 1)] }
  }
}

/** The two file suffixes reserved for schema imports. */
export const extensions = ['.schema.yaml', '.schema.yml']

function validateYaml(document: Document) {
  const diagnostics: ReturnType<typeof diagnostic>[] = []
  visit(document, (_, node) => {
    if (isAlias(node) || (isScalar(node) && !jsonScalar(node.value))) {
      const [start, end] = node.range ?? [0, 1]
      diagnostics.push(diagnostic('Expected finite JSON values without YAML aliases', start, end))
    }
    if (isMap(node)) {
      for (const { key } of node.items) {
        if (isScalar(key) && typeof key.value === 'string') continue
        const [start, end] = isScalar(key) ? key.range ?? [0, 1] : node.range ?? [0, 1]
        diagnostics.push(diagnostic('Expected a string key', start, end))
      }
    }
  })
  return diagnostics
}

function jsonScalar(value: unknown) {
  return value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)
}

function locate(document: Document, { path, message }: SchemaIssue) {
  const keys = path.split('/').slice(1).map(key => key.replaceAll('~1', '/').replaceAll('~0', '~'))
  let node = document.contents
  for (const key of keys) {
    const child = isMap(node) ? node.get(key, true) : isSeq(node) ? node.get(Number(key), true) : undefined
    if (!isMap(child) && !isSeq(child) && !isScalar(child)) break
    node = child
  }
  if (isMap(node)) {
    const bound = node.get('maximum', true) ?? node.get('exclusiveMaximum', true) ??
      node.get('maxLength', true) ?? node.get('maxItems', true) ?? node.get('maxProperties', true)
    if (isScalar(bound) && message.startsWith('Empty ')) node = bound
  }
  const [start, end] = node?.range ?? [0, 1]
  return diagnostic((path || '/') + ' ' + message, start, end)
}

function diagnostic(messageText: string, start: number, end: number) {
  return { messageText, start, length: Math.max(0, end - start), code: 1 }
}

function literal(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(literal).join(',') + ']'
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  // Computed keys preserve the JSON meaning of __proto__ in a JavaScript object literal.
  return '{' + Object.entries(value).map(([key, child]) =>
    (key === '__proto__' ? '["__proto__"]' : JSON.stringify(key)) + ':' + literal(child)
  ).join(',') + '}'
}

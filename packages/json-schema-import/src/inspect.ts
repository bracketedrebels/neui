import type { GeneralDraft7Schema } from '@neui-tools/json-schema'
import type { SchemaIssue } from './index.js'

/** Checks document-local references and, after normalization, provably empty choices. */
export function inspect(root: Schema, source?: Schema) {
  const issues: SchemaIssue[] = []
  const nodes = new Map<string, Schema>()
  const references = new Map<string, string>()
  function visit(node: Schema, path: string) {
    nodes.set(path, node)
    if (typeof node === 'boolean') return
    if (node.$schema && !/^https?:\/\/json-schema\.org\/draft-07\/schema#?$/.test(node.$schema)) {
      issues.push({ path: path + '/$schema', message: 'Expected JSON Schema Draft-07' })
    }
    if (node.$ref !== undefined) references.set(path, node.$ref)
    for (const key of ['not', 'if', 'then', 'else', 'contains', 'propertyNames', 'additionalItems', 'additionalProperties'] as const) {
      const child = node[key]
      if (child !== undefined) visit(child, path + '/' + key)
    }
    for (const key of ['oneOf', 'anyOf', 'allOf', 'items'] as const) {
      const child = node[key]
      if (child === undefined) continue
      if (isList(child)) child.forEach((value, i) => visit(value, path + '/' + key + '/' + i))
      else visit(child, path + '/' + key)
    }
    for (const key of ['definitions', 'properties', 'patternProperties', 'dependencies'] as const) {
      for (const [name, child] of Object.entries(node[key] ?? {})) {
        if (isSchema(child)) visit(child, path + '/' + key + '/' + escapeKey(name))
      }
    }
  }
  visit(root, '')
  for (const [path, ref] of references) {
    const target = pointer(ref)
    if (target === undefined || !nodes.has(target)) {
      issues.push({ path: path + '/$ref', message: 'Expected a local reference to a schema: ' + ref })
    } else references.set(path, target)
  }
  if (issues.length || source === undefined) return issues
  const input = source
  const active = new Set<string>()
  const completed = new Map<string, string | undefined>()
  function check(path: string, offered: boolean, optional = false): boolean {
    const node = nodes.get(path)
    if (node === undefined || active.has(path)) return false
    if (completed.has(path)) {
      const problem = completed.get(path)
      if (problem && offered && !optional) issues.push({ path, message: problem })
      return problem !== undefined
    }
    active.add(path)
    const target = references.get(path)
    const problem = target !== undefined
      ? (check(target, false) ? 'Reference points to an impossible schema' : undefined)
      : node === false ? 'Schema rejects every value'
      : node === true ? undefined
      : contradiction(node, path, check, nodeAt(input, path), offered)
    active.delete(path)
    completed.set(path, problem)
    if (problem && offered && !optional) issues.push({ path, message: problem })
    return problem !== undefined
  }
  check('', true)
  return issues
}

type Schema = GeneralDraft7Schema
type Model = Exclude<Schema, boolean>
type Check = (path: string, offered: boolean, optional?: boolean) => boolean

function contradiction(node: Model, path: string, check: Check, source: Schema | undefined, offered: boolean) {
  const { type, minProperties, maxProperties, minItems, maxItems, minLength, maxLength } = node
  if (node.not === true || (typeof node.not === 'object' && !Object.keys(node.not).length)) return 'Schema excludes every value'
  if (type === 'number' || type === 'integer') {
    const low = Math.max(node.minimum ?? -Infinity, node.exclusiveMinimum ?? -Infinity)
    const high = Math.min(node.maximum ?? Infinity, node.exclusiveMaximum ?? Infinity)
    const openLow = low === node.exclusiveMinimum
    const openHigh = high === node.exclusiveMaximum
    if (low > high || (low === high && (openLow || openHigh)) ||
        (type === 'integer' && (openLow ? Math.floor(low) + 1 : Math.ceil(low)) >
          (openHigh ? Math.ceil(high) - 1 : Math.floor(high)))) return 'Empty ' + type + ' range'
  }
  if (type === 'string' && (minLength ?? 0) > (maxLength ?? Infinity)) return 'Empty string length range'
  if (type === 'array') {
    if ((minItems ?? 0) > (maxItems ?? Infinity)) return 'Empty array length range'
    if (node.contains !== undefined && check(path + '/contains', false)) return 'No item can satisfy contains'
    if (isList(node.items) && node.additionalItems === false && (minItems ?? 0) > node.items.length) {
      return 'Too few tuple positions for minItems'
    }
    if (node.items !== undefined) {
      const items = isList(node.items) ? node.items : [node.items]
      for (let i = 0; i < items.length; i++) {
        const optional = i >= (minItems ?? 0)
        if (check(path + '/items' + (isList(node.items) ? '/' + i : ''), offered, optional) && !optional) {
          return 'An array item required by minItems is impossible'
        }
      }
    }
  }
  if (type === 'object') {
    const required = node.required ?? []
    if (Math.max(minProperties ?? 0, required.length) > (maxProperties ?? Infinity)) return 'Empty object size range'
    for (const name of Object.keys(node.properties ?? {})) {
      const childPath = path + '/properties/' + escapeKey(name)
      const impossible = check(childPath, offered, !required.includes(name))
      if (impossible && required.includes(name)) return 'Impossible required property: ' + name
    }
    for (const name of required) {
      if (node.additionalProperties === false && !Object.hasOwn(node.properties ?? {}, name) &&
          !Object.keys(node.patternProperties ?? {}).some(pattern => new RegExp(pattern).test(name))) {
        return 'Required property is forbidden: ' + name
      }
    }
  }
  const candidates = node.const !== undefined ? [node.const] : node.enum
  if (candidates && !candidates.some(value => matches(node, value))) return 'No constant or enum value satisfies the constraints'
  if (node.const !== undefined && node.enum && !node.enum.some(value => equal(value, node.const))) {
    return 'Constant is outside the enumeration'
  }
  if (node.allOf?.some((_, i) => check(path + '/allOf/' + i, false))) return 'Impossible allOf member'
  for (const key of ['oneOf', 'anyOf'] as const) {
    const choices = node[key]
    if (!choices) continue
    // Discrimination introduces alternatives for keywords with no declared type.
    // An empty synthetic branch does not invalidate the other JSON types.
    const explicit = typeof source === 'object' && (source[key] !== undefined || source.type !== undefined)
    const impossible = choices.map((_, i) => check(path + '/' + key + '/' + i, offered && explicit))
    if (impossible.every(Boolean)) return 'No possible ' + key + ' alternative'
  }
  return undefined
}

function matches(node: Model, value: unknown) {
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value
  const types = isList(node.type) ? node.type : [node.type]
  if (node.type !== undefined && !types.some(name => name === type || (name === 'integer' && Number.isInteger(value)))) return false
  if (typeof value === 'number') {
    return value >= (node.minimum ?? -Infinity) && value <= (node.maximum ?? Infinity) &&
      value > (node.exclusiveMinimum ?? -Infinity) && value < (node.exclusiveMaximum ?? Infinity)
  }
  if (typeof value === 'string') {
    const length = [...value].length
    return length >= (node.minLength ?? 0) && length <= (node.maxLength ?? Infinity)
  }
  return true
}

function nodeAt(source: Schema, path: string) {
  let node: unknown = source
  for (const part of path.split('/').slice(1)) {
    const key = part.replaceAll('~1', '/').replaceAll('~0', '~')
    if (node === null || typeof node !== 'object' || !Object.hasOwn(node, key)) return false
    node = Reflect.get(node, key)
  }
  return node as Schema
}

function pointer(ref: string) {
  if (ref === '#') return ''
  if (!ref.startsWith('#/')) return
  try { return decodeURIComponent(ref.slice(1)) } catch { return }
}

function escapeKey(key: string) {
  return key.replaceAll('~', '~0').replaceAll('/', '~1')
}

function isSchema(value: Schema | readonly string[]): value is Schema {
  return !Array.isArray(value)
}

function isList<T>(value: T | readonly T[] | undefined): value is readonly T[] {
  return Array.isArray(value)
}

function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  return Object.keys(a).length === Object.keys(b).length &&
    Object.entries(a).every(([key, value]) => Object.hasOwn(b, key) && equal(value, Reflect.get(b, key)))
}

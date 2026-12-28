import { isTuple, jsonTypes } from './schema.js'
import type { Draft7Schema, GeneralDraft7Schema } from './schema.js'

/** A synchronous transformation from one discriminated schema to another. */
export type Normalizer = (schema: Draft7Schema) => Draft7Schema

/**
 * Composes discriminated-schema transformations from left to right.
 * @param steps - Normalizers to run in order, without repeating discrimination.
 */
export function compose<const Steps extends readonly Normalizer[]>(...steps: Steps): (schema: Draft7Schema) => Result<Steps>
/** Applies the steps to an already discriminated schema. */
export function compose(...steps: Normalizer[]) {
  return (schema: Draft7Schema) => steps.reduce<Draft7Schema>((current, step) => step(current), schema)
}

/** Builds a pipeline with just the mandatory Draft-07 discrimination step. */
export function normalize(): Discriminate
/** Prepares a pipeline from an ordered list of normalizers. */
export function normalize<const Steps extends readonly Normalizer[]>(steps: Steps): Pipeline<Steps>
/** Prepares a pipeline from individual normalizers in execution order. */
export function normalize<const Steps extends readonly Normalizer[]>(...steps: Steps): Pipeline<Steps>
/** Captures the steps once and discriminates each input before running them. */
export function normalize(...args: (Normalizer | readonly Normalizer[])[]) {
  const pipeline = compose(...args.flatMap(step => typeof step === 'function' ? [step] : step))
  return (schema: GeneralDraft7Schema) => pipeline(discriminate(schema))
}

/** Applies a local operation bottom-up, protecting referenced schema positions. */
export function rewrite(
  operation: (node: Model, protectedKey: (key: string) => boolean) => Draft7Schema
): Normalizer {
  return schema => {
    const { needed } = locateReferences(schema)
    function visit(input: GeneralDraft7Schema, path: string): Draft7Schema {
      if (typeof input === 'boolean') return input
      const node = mapChildren(input, (child, suffix) => visit(child, path + suffix))
      // Only child schemas changed, and each transformed child is a Draft7Schema.
      const current = node as Model
      return current.$ref === undefined
        ? operation(current, key => needed.has(path + '/' + key))
        : current
    }
    return visit(schema, '')
  }
}

type Discriminate = <const S extends GeneralDraft7Schema>(schema: S) => S extends boolean ? S : Draft7Schema
type Result<Steps extends readonly Normalizer[]> = Steps extends readonly [...Normalizer[], infer Last extends Normalizer]
  ? ReturnType<Last>
  : Draft7Schema
type Pipeline<Steps extends readonly Normalizer[]> = Steps extends readonly []
  ? Discriminate
  : (schema: GeneralDraft7Schema) => Result<Steps>

type Model = Exclude<Draft7Schema, boolean>

function discriminate(schema: GeneralDraft7Schema): Draft7Schema {
  const { references, needed } = locateReferences(schema)
  const moves = new Map<string, string>()
  const pending: { node: MutableSchema; target: string; root: string }[] = []

  function visit(input: GeneralDraft7Schema, path: string): GeneralDraft7Schema {
    if (typeof input === 'boolean') return input
    const children = new Map<string, GeneralDraft7Schema>()
    const node = mapChildren(input, (child, suffix) => {
      const normalized = visit(child, path + suffix)
      if (needed.has(path + suffix)) children.set(suffix, normalized)
      return normalized
    })
    const reference = references.get(path)
    if (reference) pending.push({ node, ...reference })
    split(node, (key, destination) => {
      if (destination !== undefined) {
        moves.set(path + '/' + key, path + destination + '/' + key)
        return
      }
      // A discarded keyword can still contain a locally referenced schema.
      for (const [suffix, child] of children) {
        if (suffix === '/' + key || suffix.startsWith('/' + key + '/')) {
          const name = storeDefinition(node, suffix.slice(1), child)
          moves.set(path + suffix, path + '/definitions/' + escapeKey(name))
        }
      }
    })
    return node
  }

  const result = visit(schema, '')
  for (const { node, target, root } of pending) {
    const pointer = relocate(target, moves).slice(relocate(root, moves).length)
    if (pointer !== target.slice(root.length)) {
      node.$ref = node.$ref!.split('#')[0] + '#' + pointer.split('/').map(encodeURIComponent).join('/')
    }
  }

  // The valid input supplies non-empty lists. Each alternative now has exactly
  // the keywords for its type, a relationship TypeScript cannot infer from keys.
  return result as Draft7Schema
}

type SchemaObject = Exclude<GeneralDraft7Schema, boolean>
type MutableSchema = { -readonly [K in keyof SchemaObject]: SchemaObject[K] }
type Primitive = Extract<SchemaObject['type'], string>

const groups = {
  number: ['multipleOf', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum'],
  string: ['minLength', 'maxLength', 'pattern', 'contentMediaType', 'contentEncoding'],
  array: ['items', 'additionalItems', 'minItems', 'maxItems', 'uniqueItems', 'contains'],
  object: [
    'properties', 'patternProperties', 'additionalProperties', 'required',
    'dependencies', 'propertyNames', 'minProperties', 'maxProperties',
  ],
} as const
const specific = Object.values(groups).flat()
const singleKeys = [
  'not', 'if', 'then', 'else', 'contains', 'additionalItems', 'additionalProperties', 'propertyNames',
] as const
const listKeys = ['allOf', 'anyOf', 'oneOf'] as const
const mapKeys = ['definitions', 'properties', 'patternProperties'] as const

function split(node: MutableSchema, move: (key: string, destination?: string) => void) {
  const { type } = node
  if (node.enum?.length === 0) {
    delete node.enum
    node.allOf = [...(node.allOf ?? []), false]
  }
  if (type === undefined && !specific.some(key => node[key] !== undefined)) return

  const declared = typeof type === 'string' ? [type] : type ?? jsonTypes
  // Every integer is a number. Retaining both alternatives would break oneOf.
  const types = declared.filter(t => t !== 'integer' || !declared.includes('number'))
  const variants = types.map((type): MutableSchema => ({ type }))
  const destination = !node.oneOf ? '/oneOf'
    : !node.anyOf ? '/anyOf'
    : '/allOf/' + (node.allOf?.length ?? 0) + '/oneOf'
  for (const key of specific) {
    const value = node[key]
    if (value === undefined) continue
    const index = types.findIndex(t => belongs(t, key))
    if (index === 0 && types.length === 1) continue
    delete node[key]
    if (index < 0) {
      move(key)
      continue
    }
    Object.assign(variants[index], { [key]: value })
    move(key, destination + '/' + index)
  }

  if (types.length === 1) {
    node.type = types[0]
    return
  }
  delete node.type
  if (!node.oneOf) node.oneOf = variants
  else if (!node.anyOf) node.anyOf = variants
  else node.allOf = [...(node.allOf ?? []), { oneOf: variants }]
}

function belongs(type: Primitive, key: string) {
  const group = type === 'integer' ? 'number' : type
  return group !== 'null' && group !== 'boolean' && groups[group].some(name => name === key)
}

const escapeKey = (name: string) => name.replace(/~/g, '~0').replace(/\//g, '~1')
const isPropertyList = (value: unknown): value is readonly string[] => Array.isArray(value)

function mapChildren(schema: SchemaObject, visit: (child: GeneralDraft7Schema, suffix: string) => GeneralDraft7Schema) {
  const result = { ...schema }
  for (const key of singleKeys) {
    const child = schema[key]
    if (child !== undefined) result[key] = visit(child, '/' + key)
  }
  for (const key of listKeys) {
    const children = schema[key]
    if (children) result[key] = children.map((child, i) => visit(child, '/' + key + '/' + i))
  }
  for (const key of mapKeys) {
    const children = schema[key]
    if (children) {
      result[key] = Object.fromEntries(Object.entries(children).map(([name, child]) =>
        [name, visit(child, '/' + key + '/' + escapeKey(name))]
      ))
    }
  }
  if (schema.items !== undefined) {
    result.items = isTuple(schema.items)
      ? schema.items.map((child, i) => visit(child, '/items/' + i))
      : visit(schema.items, '/items')
  }
  if (schema.dependencies) {
    result.dependencies = Object.fromEntries(
      Object.entries(schema.dependencies).map(([name, dependency]) => [
        name, isPropertyList(dependency) ? dependency : visit(dependency, '/dependencies/' + escapeKey(name)),
      ])
    )
  }
  return result
}

function storeDefinition(node: MutableSchema, key: string, child: GeneralDraft7Schema) {
  const definitions = node.definitions ?? {}
  let name = key
  while (Object.hasOwn(definitions, name)) name += '_'
  node.definitions = { ...definitions, [name]: child }
  return name
}

function locateReferences(schema: GeneralDraft7Schema) {
  const references = new Map<string, { root: string; target: string }>()
  const needed = new Set<string>()
  const resources = new Map<string, string>()
  const pointers = new Map<string, URL>()

  const retain = (path: string) => {
    for (let prefix = path; prefix && !needed.has(prefix); prefix = prefix.slice(0, prefix.lastIndexOf('/'))) {
      needed.add(prefix)
    }
  }
  function index(node: GeneralDraft7Schema, path: string, base: URL): GeneralDraft7Schema {
    if (typeof node === 'boolean') return node
    const id = node.$id && node.$ref === undefined ? new URL(node.$id, base) : base
    if (node.$id) retain(path)
    if (!path || (id !== base && !id.hash)) {
      const resource = new URL(id)
      resource.hash = ''
      resources.set(resource.href, path)
    }
    if (node.$ref?.includes('#')) pointers.set(path, new URL(node.$ref, id))
    return mapChildren(node, (child, suffix) => index(child, path + suffix, id))
  }
  index(schema, '', new URL('https://schema.invalid/'))
  for (const [path, url] of pointers) {
    const pointer = decodeURIComponent(url.hash.slice(1))
    if (!pointer.startsWith('/')) continue
    url.hash = ''
    const root = resources.get(url.href)
    if (root === undefined) continue
    const target = root + pointer
    references.set(path, { root, target })
    retain(target)
  }
  return { references, needed }
}

function relocate(path: string, moves: ReadonlyMap<string, string>) {
  let result = path
  // Apply the innermost move first, while all original ancestor paths still match.
  for (let prefix = path; prefix; prefix = prefix.slice(0, prefix.lastIndexOf('/'))) {
    const destination = moves.get(prefix)
    if (destination !== undefined) result = destination + result.slice(prefix.length)
  }
  return result
}

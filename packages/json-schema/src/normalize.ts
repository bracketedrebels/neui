import { isTuple } from './schema.js'
import type { Draft7Schema, GeneralDraft7Schema } from './schema.js'

/**
 * Converts a valid Draft-07 schema to the discriminated representation.
 * Preserves the accepted instances and the locations of existing subschemas.
 * @param schema - A valid Draft-07 schema. Treat the input and result as immutable.
 */
export function normalize<const S extends Draft7Schema>(schema: S): S
/** Converts an independent-keyword schema to the discriminated representation. */
export function normalize<const S extends GeneralDraft7Schema>(schema: S): Draft7Schema
/** Normalizes every Draft-07 subschema in the supplied document. */
export function normalize(schema: GeneralDraft7Schema): Draft7Schema {
  // The input supplies valid lists. Each visited object now has a matching
  // type for every keyword group, a relationship TypeScript cannot infer from keys.
  return visit(schema) as Draft7Schema
}

type SchemaObject = Exclude<GeneralDraft7Schema, boolean>
type Primitive = Extract<SchemaObject['type'], string>

const allTypes = ['null', 'boolean', 'number', 'string', 'array', 'object'] as const
const groups = [
  ['number', ['multipleOf', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum']],
  ['string', ['minLength', 'maxLength', 'pattern', 'contentMediaType', 'contentEncoding']],
  ['array', ['items', 'additionalItems', 'minItems', 'maxItems', 'uniqueItems', 'contains']],
  ['object', [
    'properties', 'patternProperties', 'additionalProperties', 'required',
    'dependencies', 'propertyNames', 'minProperties', 'maxProperties',
  ]],
] as const

const singleKeys = [
  'not', 'if', 'then', 'else', 'contains', 'additionalItems', 'additionalProperties', 'propertyNames',
] as const
const listKeys = ['allOf', 'anyOf', 'oneOf'] as const
const mapKeys = ['definitions', 'properties', 'patternProperties'] as const

function visit(schema: GeneralDraft7Schema): GeneralDraft7Schema {
  if (typeof schema === 'boolean') return schema
  const result = { ...schema }

  for (const key of singleKeys) {
    const child = schema[key]
    if (child !== undefined) result[key] = visit(child)
  }
  for (const key of listKeys) {
    const children = schema[key]
    if (children) result[key] = children.map(visit)
  }
  for (const key of mapKeys) {
    const children = schema[key]
    if (children) {
      result[key] = Object.fromEntries(Object.entries(children).map(([name, child]) => [name, visit(child)]))
    }
  }
  if (schema.items !== undefined) {
    result.items = isTuple(schema.items) ? schema.items.map(visit) : visit(schema.items)
  }
  if (schema.dependencies) {
    result.dependencies = Object.fromEntries(
      Object.entries(schema.dependencies).map(([name, dependency]) => [
        name, isPropertyList(dependency) ? dependency : visit(dependency),
      ])
    )
  }
  // Draft-07 recommends a non-empty enum. An empty enum rejects every value.
  if (schema.enum?.length === 0) {
    delete result.enum
    result.allOf = [...(result.allOf ?? []), false]
  }
  return discriminate(result)
}

const isPropertyList = (value: unknown): value is readonly string[] => Array.isArray(value)

function discriminate(schema: SchemaObject) {
  const { type } = schema
  const required = groups.filter(([, keys]) => keys.some(key => schema[key] !== undefined))
  if (!required.length) return schema
  if (type === undefined) return { ...schema, type: allTypes }

  const types = new Set<Primitive>(typeof type === 'string' ? [type] : type)
  const missing = required
    .map(([group]) => group)
    .filter(group => !types.has(group) && !(group === 'number' && types.has('integer')))
  if (!missing.length) return schema

  // Keep the original assertion at the end so existing JSON Pointers into allOf
  // and into otherwise inactive keyword groups keep their targets.
  return { ...schema, type: [...types, ...missing], allOf: [...(schema.allOf ?? []), { type }] }
}

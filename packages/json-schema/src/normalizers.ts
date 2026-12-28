import { hoist } from './hoist.js'
import { rewrite } from './normalize.js'
import { jsonTypes } from './schema.js'
import type { Draft7Schema } from './schema.js'

/** Adds the enum for a shared required oneOf tag while retaining each branch's constraints. */
export const hoistEnum = rewrite(node => {
  if (!node.oneOf || (node.type !== undefined && node.type !== 'object')) return node
  // An untyped properties fragment already has a branch for each JSON type.
  // An object parent makes just its object branch relevant to tag discovery.
  const [first, ...rest] = node.oneOf.map(branch =>
    node.type === 'object' && typeof branch === 'object'
      ? typePartition(branch)?.get('object') ?? branch
      : branch
  )
  const oneOf = [first, ...rest] as const
  const tag = lookup({ ...node, oneOf })
  if (!tag) return node
  const { key, field } = tag
  // A reference ignores its sibling keywords in Draft-07.
  if (field.$ref !== undefined || oneOf.some(branch => {
    if (typeof branch !== 'object') return false
    const property = branch.properties?.[key]
    return branch.$ref !== undefined || (typeof property === 'object' && property.$ref !== undefined)
  })) return node

  // Declaring a new property can exempt it from an existing additionalProperties rule.
  const closed = node.additionalProperties !== undefined && node.additionalProperties !== true
  if (closed && !Object.hasOwn(node.properties ?? {}, key)) return node
  return { ...node, type: 'object', properties: { ...node.properties, [key]: field } }
})

/** Merges compatible simple allOf members, including required lists and numeric bounds. */
export const mergeAllOf = rewrite((node, protectedKey) => {
  if (!node.allOf || protectedKey('allOf')) return node
  const { allOf, ...base } = node
  return mergeParts([base, ...allOf]) ?? node
})

/** Replaces a single oneOf alternative with its constraints, preserving siblings. */
export const unwrapOneOf = unwrap('oneOf')

/** Replaces a single anyOf alternative with its constraints, preserving siblings. */
export const unwrapAnyOf = unwrap('anyOf')

/** Resolves constant conditionals and removes ignored then and else keywords. */
export const simplifyIf = rewrite((node, protectedKey) => {
  const { if: condition, then, else: otherwise, ...base } = node
  if (condition === undefined && then === undefined && otherwise === undefined) return node
  if (['if', 'then', 'else'].some(protectedKey)) return node
  if (condition === undefined) return base
  const matches = constantCondition(node.type, condition)
  if (matches === undefined) return node
  return conjoin(base, (matches ? then : otherwise) ?? true)
})

type Model = Exclude<Draft7Schema, boolean>
type Primitive = Extract<Model['type'], string>

const lookup = hoist()
const lowerBounds = ['minimum', 'exclusiveMinimum', 'minLength', 'minItems', 'minProperties'] as const
const upperBounds = ['maximum', 'exclusiveMaximum', 'maxLength', 'maxItems', 'maxProperties'] as const

function constantCondition(type: Model['type'], condition: Draft7Schema) {
  if (typeof condition === 'boolean') return condition
  const keys = Object.keys(condition)
  if (!keys.length) return true
  if (keys.length !== 1) return
  if (typeof condition.not === 'boolean') return !condition.not
  if (typeof type !== 'string' || typeof condition.type !== 'string') return
  if (type === condition.type || (type === 'integer' && condition.type === 'number')) return true
  if (type === 'number' && condition.type === 'integer') return
  return false
}

function unwrap(key: 'oneOf' | 'anyOf') {
  return rewrite((node, protectedKey) => {
    const alternatives = node[key]
    if (alternatives?.length !== 1 || protectedKey(key)) return node
    const { [key]: _, ...base } = node
    return conjoin(base, alternatives[0])
  })
}

function conjoin(base: Model, child: Draft7Schema): Draft7Schema {
  if (child === true) return base
  if (!Object.keys(base).length) return child
  // Conjunction is still required when two constraints cannot share a keyword.
  return mergeParts([base, child]) ?? { ...base, allOf: [...(base.allOf ?? []), child] }
}

function mergeParts(parts: readonly Draft7Schema[]): Draft7Schema | undefined {
  const models = parts.filter((part): part is Model => typeof part === 'object' && Object.keys(part).length > 0)
  if (parts.includes(false)) return models.length ? undefined : false
  if (!models.length) return {}
  if (models.length === 1) return models[0]

  // Discrimination expands untyped keywords into six disjoint alternatives.
  // Intersect these by type, without distributing arbitrary oneOf groups.
  const partitions = models.map(typePartition)
  if (!partitions.some(Boolean)) return mergeSimple(models)
  const type = models.find(model => typeof model.type === 'string')?.type
  const project = (type: Primitive) => mergeSimple(models.map((model, i) =>
    partitions[i]?.get(type === 'integer' ? 'number' : type) ?? model
  ))
  if (typeof type === 'string') return project(type)
  const [first, ...rest] = jsonTypes.map(project)
  if (first === undefined || !rest.every(branch => branch !== undefined)) return
  return { oneOf: [first, ...rest] }
}

function typePartition(node: Model) {
  if (Object.keys(node).length !== 1 || node.oneOf?.length !== jsonTypes.length) return
  const branches = new Map<Primitive, Model>()
  for (const branch of node.oneOf) {
    if (typeof branch !== 'object' || typeof branch.type !== 'string' || branch.$ref !== undefined) return
    branches.set(branch.type, branch)
  }
  if (jsonTypes.every(type => branches.has(type))) return branches
}

function mergeSimple(models: readonly Model[]): Draft7Schema | undefined {
  // additionalProperties and additionalItems depend on the other keywords in
  // their own schema. Moving declarations across that boundary can change validation.
  const propertyRules = models.filter(model =>
    model.properties || model.patternProperties || model.additionalProperties !== undefined
  )
  if (propertyRules.length > 1 && propertyRules.some(model => model.additionalProperties !== undefined)) return
  const itemRules = models.filter(model => model.items !== undefined || model.additionalItems !== undefined)
  if (itemRules.length > 1) return

  const merged = new Map<string, unknown>()
  const required = new Set<string>()
  const properties = new Map<string, Draft7Schema>()
  for (const model of models) {
    if (model.oneOf || model.anyOf || model.allOf || model.if !== undefined || model.not !== undefined ||
        model.$ref !== undefined || model.$id !== undefined) {
      return undefined
    }
    for (const key of model.required ?? []) required.add(key)
    for (const [key, child] of Object.entries(model.properties ?? {})) {
      if (properties.has(key) && properties.get(key) !== child) return undefined
      properties.set(key, child)
    }
    for (const [key, value] of Object.entries(model)) {
      if (key === 'required' || key === 'properties') continue
      const previous = merged.get(key)
      if (previous === undefined || previous === value) {
        merged.set(key, value)
      } else if (key === 'type' && [value, previous].includes('integer') && [value, previous].includes('number')) {
        merged.set('type', 'integer')
      } else if (typeof previous === 'number' && typeof value === 'number' && lowerBounds.some(k => k === key)) {
        merged.set(key, Math.max(previous, value))
      } else if (typeof previous === 'number' && typeof value === 'number' && upperBounds.some(k => k === key)) {
        merged.set(key, Math.min(previous, value))
      } else return undefined
    }
  }
  if (required.size) merged.set('required', [...required])
  if (properties.size) merged.set('properties', Object.fromEntries(properties))
  // All typed fragments agreed on a type, or the intersection narrowed number to integer.
  return Object.fromEntries(merged) as Model
}

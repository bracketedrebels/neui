import { typePartition } from './alternatives.js'
import { jsonTypes } from './schema.js'
import type { Draft7Schema } from './schema.js'

/** Combines two schemas, retaining separate assertions when merging would change validation. */
export function conjoin(base: Model, child: Draft7Schema): Draft7Schema {
  if (child === true) return base
  if (!Object.keys(base).length) return child
  // Conjunction is still required when two constraints cannot share a keyword.
  return mergeParts([base, child]) ?? { ...base, allOf: [...(base.allOf ?? []), child] }
}

/** Combines compatible intersections and signals when they must stay separate. */
export function mergeParts(parts: readonly Draft7Schema[]): Draft7Schema | undefined {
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

type Model = Exclude<Draft7Schema, boolean>
type Primitive = Extract<Model['type'], string>

const lowerBounds = ['minimum', 'exclusiveMinimum', 'minLength', 'minItems', 'minProperties'] as const
const upperBounds = ['maximum', 'exclusiveMaximum', 'maxLength', 'maxItems', 'maxProperties'] as const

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

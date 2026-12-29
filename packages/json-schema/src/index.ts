import { isTuple } from './schema.js'
import merge from 'json-schema-merge-allof'
import type { Draft7Schema } from './schema.js'
import type { Satisfies } from './infer.js'

/** Creates a cached lookup for shared object oneOf tags. */
export { hoist } from './hoist.js'
/** Describes the projected enumeration, titles and branch targets. */
export type { Discriminator } from './hoist.js'

/** Composes normalizers for an already discriminated schema. */
export { compose } from './normalize.js'
/** Prepares a pipeline that discriminates the input before running its normalizers. */
export { normalize } from './normalize.js'
/** A transformation between discriminated schemas. */
export type { Normalizer } from './normalize.js'
/** Runs all built-in normalizers in dependency order. */
export { everything } from './normalizers/everything.js'
/** Projects a shared required oneOf discriminator onto its parent field. */
export { hoistEnum } from './normalizers/hoistEnum.js'
/** Merges compatible simple allOf constraints. */
export { mergeAllOf } from './normalizers/mergeAllOf.js'
/** Collapses a oneOf containing one schema. */
export { unwrapOneOf } from './normalizers/unwrapOneOf.js'
/** Collapses an anyOf containing one schema. */
export { unwrapAnyOf } from './normalizers/unwrapAnyOf.js'
/** Selects the statically known branch of a conditional. */
export { simplifyIf } from './normalizers/simplifyIf.js'

/** Replaces a single enum value with an equivalent const. */
export { singletonEnumToConst } from './normalizers/singletonEnumToConst.js'
/** Projects common object properties and required names from oneOf branches. */
export { hoistCommonProperties } from './normalizers/hoistCommonProperties.js'
/** Collects distinct constant alternatives into an enum. */
export { constantsToEnum } from './normalizers/constantsToEnum.js'
/** Simplifies boolean members of composition groups. */
export { simplifyBooleans } from './normalizers/simplifyBooleans.js'

/** Draft-07 schema with independent keyword groups, accepted by normalize. */
export type { GeneralDraft7Schema } from './schema.js'

/** Draft-07 schema with keyword groups determined by the declared type. */
export type { Draft7Schema }
/** Infers the data described by a literal schema. */
export type { Satisfies }

/**
 * Binds a schema to a synchronous check. An empty issue list indicates success.
 * @typeParam Issues - The caller's collection of validation errors.
 * @param schema - The schema to check incoming values against.
 */
export type Validator<Issues extends readonly unknown[] = readonly unknown[]> = (
  schema: Draft7Schema
) => (value: unknown) => Issues

/** A decision sequence at one data location. Array offsets are numbers. */
export type BranchPoint = {
  readonly path: readonly (string | number)[]
  readonly decisions: readonly string[]
}

/** Active data schema with composition removed along properties and array positions. */
export type ResolvedSchema = boolean | Active<SchemaObject>

/** Schema operations sharing a validator and a cache of resolved models. */
export type Traversal = {
  /**
   * Selects branches for a value and combines their constraints with the base schema.
   * @param schema - The schema whose branches should be resolved.
   * @returns A function accepting a value and returning the model and ordered branch decisions.
   * @throws When no alternative matches a oneOf or anyOf group.
   */
  resolve: (schema: Draft7Schema) => (value: unknown) => {
    model: Exclude<Draft7Schema, boolean>
    branches: string[]
  }
  /**
   * Projects declared properties and array positions for a valid current value.
   * Decisions are grouped by data path in depth-first order, starting at [].
   * @throws When a visited alternative group has no matching branch.
   */
  debranch: (schema: Draft7Schema) => (value: unknown) => {
    model: ResolvedSchema
    branches: readonly BranchPoint[]
  }
  /**
   * Returns the first accepted candidate, or undefined if the search is exhausted.
   * @param schema - The schema used to generate and check candidates.
   */
  define: <const S extends Draft7Schema>(schema: S) => Satisfies<S> | undefined
  /**
   * Repairs an edit and projects the accepted value. Returns undefined when
   * the branch is ambiguous or the generated value fails validation.
   * Valid values and unchanged subtrees retain their references.
   */
  redefine: <const S extends Draft7Schema>(schema: S) => (edit: unknown) => {
    value: Satisfies<S>
    model: ResolvedSchema
    branches: readonly BranchPoint[]
  } | undefined
}

/**
 * Creates operations for branch selection and initial value generation.
 * @param validate - Required synchronous validator used for all candidate and branch checks.
 */
export function traversal(validate: Validator): Traversal {
  if (typeof validate !== 'function') throw new TypeError('Expected a schema validator')

  const valid = (schema: Draft7Schema) => {
    const check = validate(schema)
    return (value: unknown) => check(value).length === 0
  }
  const cache = new WeakMap<SchemaObject, Map<string, Draft7Schema>>()
  const project = (schema: Draft7Schema, value: unknown, repairing: boolean) => {
    const branches: string[] = []
    function select(node: Draft7Schema): Draft7Schema {
      if (typeof node === 'boolean') return node
      const { oneOf, anyOf, allOf, if: condition, then, else: otherwise, ...base } = node
      if (!oneOf && !anyOf && !allOf && condition === undefined) return node
      const parts = [base, ...(allOf ?? []).map(select)]
      const choose = (kind: 'oneOf' | 'anyOf', choices: readonly Draft7Schema[] | undefined) => {
        if (!choices) return
        let index = choices.findIndex((choice) => valid(choice)(value))
        if (index < 0 && repairing) index = taggedChoice(choices, base.required, value)
        if (index < 0) throw new MissingBranch('No matching ' + kind + ' branch')
        branches.push(kind + ':' + index)
        parts.push(select(choices[index]))
      }
      choose('oneOf', oneOf)
      choose('anyOf', anyOf)
      if (condition !== undefined) {
        const pass = valid(condition)(value)
        branches.push(pass ? 'then' : 'else')
        parts.push(select((pass ? then : otherwise) ?? true))
      }
      const key = branches.join('/')
      const entries = cache.get(node) ?? new Map<string, Draft7Schema>()
      const cached = entries.get(key)
      if (cached !== undefined) return cached

      const model = combine(parts)
      entries.set(key, model)
      cache.set(node, entries)
      return model
    }
    const model = select(schema)
    return { model: typeof model === 'boolean' ? {} : model, branches }
  }

  function define<const S extends Draft7Schema>(schema: S): Satisfies<S> | undefined {
    const accepts = valid(schema)
    for (const candidate of candidates(define, schema)) {
      if (accepts(candidate)) return candidate as Satisfies<S>
    }
    return undefined
  }
  const resolve = (schema: Draft7Schema) => (value: unknown) => project(schema, value, false)
  const debranch = createDebranch(resolve)

  function repair(schema: Draft7Schema, edit: unknown, accepts = valid(schema)): unknown {
    if (edit === undefined) return define(schema)
    if (accepts(edit)) return edit
    if (typeof schema === 'boolean') return undefined
    const candidate = rebuild(project(schema, edit, true).model, edit)
    return candidate !== undefined && accepts(candidate) ? candidate : undefined
  }

  function rebuild(model: SchemaObject, edit: unknown): unknown {
    if (isRecord(edit) && (model.type === 'object' || model.properties)) {
      const { properties = {}, required = [], additionalProperties } = model
      const entries: [string, unknown][] = []
      for (const key of new Set([...Object.keys(edit), ...required])) {
        const declared = Object.hasOwn(properties, key)
        if (!declared && additionalProperties === false && !model.patternProperties) continue
        const child = declared ? properties[key] : additionalProperties ?? true
        const next = repair(child, Object.hasOwn(edit, key) ? edit[key] : undefined)
        if (next === undefined) return undefined
        entries.push([key, next])
      }
      return Object.fromEntries(entries)
    }
    if (Array.isArray(edit) && model.type === 'array') {
      const { items, minItems = 0, additionalItems } = model
      const values: unknown[] = []
      for (let i = 0; i < Math.max(edit.length, minItems); i++) {
        const child = isTuple(items) ? items[i] ?? additionalItems : items
        const next = repair(child ?? true, edit[i])
        if (next === undefined) return undefined
        values.push(next)
      }
      return values
    }
    return define<Draft7Schema>(model)
  }

  function redefine<const S extends Draft7Schema>(schema: S) {
    const active = debranch(schema)
    const accepts = valid(schema)
    return (edit: unknown) => {
      try {
        const value = repair(schema, edit, accepts)
        if (value === undefined) return undefined
        return { value: value as Satisfies<S>, ...active(value) }
      } catch (error) {
        if (error instanceof MissingBranch) return undefined
        throw error
      }
    }
  }

  return { define, resolve, debranch, redefine }
}

class MissingBranch extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

// Only infer a missing decision from a shared, required constant property.
function taggedChoice(choices: readonly Draft7Schema[], required: readonly string[] = [], value: unknown) {
  if (!isRecord(value)) return -1
  const candidates = new Set(choices.keys())
  let tagged = false
  for (const key of Object.keys(value)) {
    const tags = choices.map(choice => {
      if (typeof choice === 'boolean' || !(required.includes(key) || choice.required?.includes(key))) return
      const field = choice.properties?.[key]
      return typeof field === 'object' ? field.const : undefined
    })
    if (tags.some(tag => tag === undefined || (tag !== null && typeof tag === 'object'))) continue
    tagged = true
    for (const index of candidates) if (tags[index] !== value[key]) candidates.delete(index)
  }
  return tagged && candidates.size === 1 ? [...candidates][0] : -1
}

type SchemaObject = Exclude<Draft7Schema, boolean>

type Active<T> = {
  [K in keyof T]:
    K extends 'oneOf' | 'anyOf' | 'allOf' | 'if' | 'then' | 'else' ? never :
    T[K] extends undefined ? T[K] :
    K extends 'properties' ? Readonly<Record<string, ResolvedSchema>> :
    K extends 'items' ? ResolvedSchema | readonly [ResolvedSchema, ...ResolvedSchema[]] :
    K extends 'additionalItems' ? ResolvedSchema :
    T[K]
}

const combine = (parts: readonly Draft7Schema[]) =>
  merge({ allOf: parts.filter((part) => part !== true) }, { ignoreAdditionalProperties: true })

function createDebranch(resolve: Traversal['resolve']): Traversal['debranch'] {
  // Cache only schema structure. Branch choices always depend on the current value.
  const dynamic = new WeakMap<SchemaObject, boolean>()
  function needsVisit(schema: Draft7Schema): boolean {
    if (typeof schema === 'boolean') return false
    const known = dynamic.get(schema)
    if (known !== undefined) return known
    const { properties, items, additionalItems } = schema
    const needed = hasComposition(schema)
      || (properties !== undefined && Object.values(properties).some(needsVisit))
      || (items !== undefined && (isTuple(items) ? items.some(needsVisit) : needsVisit(items)))
      || (additionalItems !== undefined && needsVisit(additionalItems))
    dynamic.set(schema, needed)
    return needed
  }

  return schema => value => {
    const branches: BranchPoint[] = []
    const path: (string | number)[] = []

    function visit(node: Draft7Schema, data: unknown): Draft7Schema {
      if (typeof node === 'boolean' || !needsVisit(node)) return node
      let model = node
      if (hasComposition(node)) {
        const result = resolve(node)(data)
        if (result.branches.length) branches.push({ path: [...path], decisions: result.branches })
        model = result.model
        // Standalone then/else have no effect without if.
        if (model.then !== undefined || model.else !== undefined) {
          const { then, else: otherwise, ...rest } = model
          model = rest
        }
      }

      const { properties, items, additionalItems } = model
      if (properties) {
        let copy: Record<string, Draft7Schema> | undefined
        for (const [key, child] of Object.entries(properties)) {
          if (!needsVisit(child)) continue
          const present = data !== null && typeof data === 'object' && !Array.isArray(data) && Object.hasOwn(data, key)
          path.push(key)
          const next = present ? visit(child, Reflect.get(data, key)) : undefined
          path.pop()
          if (next === child) continue
          copy ??= { ...properties }
          if (next === undefined) delete copy[key]
          else copy[key] = next
        }
        if (copy) model = { ...model, properties: copy }
      }

      const tuple = isTuple(items)
      const dynamicItems = items !== undefined && (tuple ? items.some(needsVisit) : needsVisit(items))
      if (model.items !== undefined && (dynamicItems || (tuple && needsVisit(additionalItems ?? true)))) {
        const positions: Draft7Schema[] = []
        const values = Array.isArray(data) ? data : []
        for (let index = 0; index < values.length; index++) {
          const child = tuple ? items[index] ?? additionalItems ?? true : items
          path.push(index)
          positions.push(visit(child ?? true, values[index]))
          path.pop()
        }
        const [first, ...rest] = positions
        return first === undefined
          ? { ...model, items: false, additionalItems: false }
          : { ...model, items: [first, ...rest], additionalItems: false }
      }
      if (!tuple && additionalItems !== undefined && needsVisit(additionalItems)) {
        const { additionalItems: ignored, ...rest } = model
        return rest
      }
      return model
    }

    // Every reachable properties/items edge has been checked or proven static.
    const model = visit(schema, value) as ResolvedSchema
    return { model, branches }
  }
}

function hasComposition(schema: SchemaObject) {
  return !!(schema.oneOf || schema.anyOf || schema.allOf)
    || schema.if !== undefined || schema.then !== undefined || schema.else !== undefined
}

function* candidates(define: Traversal['define'], schema: Draft7Schema): Generator<unknown> {
  if (schema === false) return
  if (schema === true) {
    yield null
    return
  }
  const { oneOf, anyOf, allOf, if: condition, then, else: otherwise, ...base } = schema
  if (schema.default !== undefined) yield schema.default
  if (schema.const !== undefined) yield schema.const
  if (schema.enum) yield* schema.enum
  if (allOf || oneOf || anyOf || condition !== undefined) {
    for (const exclusive of oneOf ?? [true]) {
      for (const alternative of anyOf ?? [true]) {
        for (const conditional of condition === undefined ? [true] : [then ?? true, otherwise ?? true]) {
          const parts = [base, ...(allOf ?? []), exclusive, alternative, conditional]
          if (parts.includes(false)) continue
          let merged: Draft7Schema
          try {
            merged = combine(parts)
          } catch {
            continue
          }
          yield* candidates(define, merged)
        }
      }
    }
    return
  }
  if (schema.properties || schema.type === 'object') {
    const entries = Object.entries(schema.properties ?? {})
      .map(([key, property]) => [key, define(property)] as const)
      .filter(([, v]) => v !== undefined)
    yield Object.fromEntries(entries)
    yield Object.fromEntries(entries.filter(([k]) => schema.required?.includes(k)))
  }
  if (schema.type === 'array') {
    const items = schema.items
    yield Array.from({ length: schema.minItems ?? 0 }, (_, i) =>
      define(isTuple(items) ? items[i] ?? schema.additionalItems ?? true : items ?? true)
    )
  }
  if (schema.type === 'string') yield ' '.repeat(schema.minLength ?? 0)
  if (schema.type === 'integer' || schema.type === 'number') {
    const step = schema.multipleOf ?? 1
    const low =
      schema.minimum ?? (schema.exclusiveMinimum === undefined ? undefined : schema.exclusiveMinimum + step)
    const high =
      schema.maximum ?? (schema.exclusiveMaximum === undefined ? undefined : schema.exclusiveMaximum - step)
    if (low !== undefined) yield Math.ceil(low / step) * step
    if (high !== undefined) yield Math.floor(high / step) * step
  }
  yield* [null, true, false, 0, '', {}, []]
}

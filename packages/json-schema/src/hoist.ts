import { isTuple } from './schema.js'
import type { Draft7Schema } from './schema.js'

/** A shared constant property and the original constraints for each of its values. */
export type Discriminator = {
  readonly key: string
  readonly field: Model & { readonly enum: readonly [Tag, ...Tag[]] }
  readonly targets: ReadonlyMap<Tag, Draft7Schema>
  readonly titles: ReadonlyMap<Tag, string>
}

/**
 * Creates a lookup for object oneOf discriminators, cached by schema identity.
 * An optional root primes the cache. Newly encountered nodes are analyzed on demand.
 * Treat the input and returned descriptors as immutable.
 */
export function hoist(root?: Draft7Schema) {
  const cache = new WeakMap<Model, Discriminator | undefined>()

  function prepare(schema: Draft7Schema) {
    if (typeof schema === 'boolean' || cache.has(schema)) return
    cache.set(schema, discriminator(schema))
    for (const child of Object.values(schema.properties ?? {})) prepare(child)
    for (const group of [schema.oneOf, schema.anyOf, schema.allOf]) group?.forEach(prepare)
    if (schema.then) prepare(schema.then)
    if (schema.else) prepare(schema.else)
    const { items, additionalItems } = schema
    if (items !== undefined) {
      if (isTuple(items)) items.forEach(prepare)
      else prepare(items)
    }
    if (additionalItems !== undefined) prepare(additionalItems)
  }

  if (root !== undefined) prepare(root)
  return (schema: Draft7Schema) => {
    if (typeof schema === 'boolean') return
    prepare(schema)
    return cache.get(schema)
  }
}

type Model = Exclude<Draft7Schema, boolean>
type Tag = string | number | boolean | null

function discriminator(schema: Model): Discriminator | undefined {
  const variants = schema.oneOf
  if (!variants || variants.length < 2) return
  const first = variants[0]
  if (typeof first !== 'object' || first.type !== 'object') return
  for (const key of Object.keys(first.properties ?? {})) {
    const base = schema.properties?.[key]
    if (base === false || (typeof base === 'object' && (base.readOnly || 'const' in base))) continue
    const targets = new Map<Tag, Draft7Schema>()
    const titles = new Map<Tag, string>()
    for (const variant of variants) {
      if (typeof variant !== 'object' || variant.type !== 'object') break
      if (!variant.required?.includes(key) && !schema.required?.includes(key)) break
      const tag = variant.properties?.[key]
      if (typeof tag !== 'object' || tag.readOnly) break
      const value = tag.const
      if (value === undefined || (value !== null && typeof value === 'object') || targets.has(value)) break
      if (typeof base === 'object' && base.enum && !base.enum.includes(value)) break
      targets.set(value, { ...schema, oneOf: [variant] })
      if (variant.title !== undefined) titles.set(value, variant.title)
    }
    if (targets.size !== variants.length) continue
    const [head, ...tail] = targets.keys()
    const field = {
      ...(schema.title === undefined ? {} : { title: schema.title }),
      ...(schema.description === undefined ? {} : { description: schema.description }),
      ...(typeof base === 'object' ? base : {}),
      enum: [head, ...tail] as const,
    }
    return { key, field, targets, titles }
  }
}

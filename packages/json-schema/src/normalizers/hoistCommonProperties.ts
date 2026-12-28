import { objectAlternative } from '../alternatives.js'
import { equal } from '../equal.js'
import { rewrite } from '../normalize.js'
import type { Draft7Schema } from '../schema.js'

/** Promotes identical properties and common requirements from object alternatives. */
export const hoistCommonProperties = rewrite((node, protectedKey) => {
  if (!node.oneOf || node.oneOf.length < 2 || protectedKey('oneOf')) return node
  if (node.type !== undefined && node.type !== 'object') return node
  const choices = node.oneOf.map(branch => objectAlternative(node, branch))
  if (!choices.every(isObject)) return node

  const [first, ...others] = choices
  const common = Object.entries(first.properties ?? {}).filter(([key, field]) => {
    const parent = node.properties?.[key]
    if (parent !== undefined && !equal(parent, field)) return false
    if (parent === undefined && closed(node)) return false
    return others.every(branch => equal(branch.properties?.[key], field))
  })
  const required = (first.required ?? []).filter(key => others.every(branch => branch.required?.includes(key)))
  if (!common.length && !required.length) return node

  const keys = new Set(common.map(([key]) => key))
  const names = new Set(required)
  const [head, ...tail] = node.oneOf.map((branch, index) => {
    const selected = choices[index]
    const reduced = removeCommon(selected, keys, names)
    if (branch === selected || typeof branch === 'boolean' || !branch.oneOf) return reduced
    const [first, ...rest] = branch.oneOf.map(child => child === selected ? reduced : child)
    return { ...branch, oneOf: [first, ...rest] as const }
  })
  return {
    ...node,
    type: 'object',
    ...(common.length ? { properties: { ...node.properties, ...Object.fromEntries(common) } } : {}),
    ...(required.length ? { required: [...new Set([...(node.required ?? []), ...required])] } : {}),
    oneOf: [head, ...tail],
  }
})

type ObjectSchema = Extract<Draft7Schema, { type: 'object' }>

function isObject(branch: Draft7Schema): branch is ObjectSchema {
  return typeof branch === 'object' && branch.type === 'object' && branch.$ref === undefined
}

function closed({ additionalProperties }: Exclude<Draft7Schema, boolean>) {
  return additionalProperties !== undefined && additionalProperties !== true
}

function removeCommon(branch: ObjectSchema, keys: ReadonlySet<string>, names: ReadonlySet<string>) {
  const result = { ...branch }
  // A closed branch must still recognize the names declared on its parent.
  if (!closed(branch) && branch.properties && keys.size) {
    const remaining = Object.entries(branch.properties).filter(([key]) => !keys.has(key))
    if (remaining.length) result.properties = Object.fromEntries(remaining)
    else delete result.properties
  }
  if (branch.required && names.size) {
    const remaining = branch.required.filter(key => !names.has(key))
    if (remaining.length) result.required = remaining
    else delete result.required
  }
  return result
}

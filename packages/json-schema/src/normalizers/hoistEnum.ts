import { hoist } from '../hoist.js'
import { rewrite } from '../normalize.js'
import { objectAlternative } from '../alternatives.js'

/** Adds the enum for a shared required oneOf tag while retaining each branch's constraints. */
export const hoistEnum = rewrite((node, protectedKey) => {
  if (!node.oneOf || (node.type !== undefined && node.type !== 'object')) return node
  const [first, ...rest] = node.oneOf.map(branch => objectAlternative(node, branch))
  const oneOf = [first, ...rest] as const
  const tag = lookup({ ...node, oneOf })
  if (!tag) return node
  const { key, field } = tag
  // Other schemas referencing this position must not inherit the projected enum.
  if (protectedKey('properties/' + key.replace(/~/g, '~0').replace(/\//g, '~1'))) return node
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

const lookup = hoist()

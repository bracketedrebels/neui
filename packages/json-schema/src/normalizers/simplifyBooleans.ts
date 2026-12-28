import { rewrite } from '../normalize.js'
import type { Draft7Schema } from '../schema.js'

/** Simplifies boolean operands while retaining the exact-one semantics of oneOf. */
export const simplifyBooleans = rewrite((node, protectedKey) => {
  let result: Draft7Schema = node
  for (const key of ['allOf', 'anyOf', 'oneOf', 'not'] as const) {
    if (typeof result === 'boolean' || protectedKey(key)) continue
    const { [key]: group, ...base } = result
    if (key === 'not') {
      if (typeof group === 'boolean') result = constrain(base, !group)
      continue
    }
    const members = result[key]
    if (!members?.some(member => typeof member === 'boolean')) continue
    if (key === 'allOf' && members.includes(false)) return constrain(base, false)
    if (key === 'anyOf' && members.includes(true)) {
      result = constrain(base, true)
      continue
    }
    const [first, ...rest] = members.filter(member => typeof member !== 'boolean')
    if (key === 'oneOf' && members.includes(true)) {
      if (members.filter(member => member === true).length > 1) return constrain(base, false)
      if (first === undefined) result = constrain(base, true)
      else {
        const excluded = rest.length ? { anyOf: [first, ...rest] as const } : first
        result = result.not === undefined
          ? { ...base, not: excluded }
          : { ...base, allOf: [...(result.allOf ?? []), { not: excluded }] }
      }
      continue
    }
    result = first === undefined ? constrain(base, key === 'allOf') : { ...base, [key]: [first, ...rest] }
  }
  return result
})

type Model = Exclude<Draft7Schema, boolean>

function constrain(base: Model, truth: boolean): Draft7Schema {
  if (!Object.keys(base).length) return truth
  if (truth) return base
  // Keep annotations and definitions on a schema that rejects every instance.
  return base.not === undefined
    ? { ...base, not: true }
    : { ...base, allOf: [...(base.allOf ?? []), false] }
}

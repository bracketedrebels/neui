import { equal } from '../equal.js'
import { rewrite } from '../normalize.js'
import { matchesType } from '../schema.js'
import type { JSONValue } from '../schema.js'

/** Replaces distinct constant oneOf alternatives with an ordered enum. */
export const constantsToEnum = rewrite((node, protectedKey) => {
  if (!node.oneOf || node.oneOf.length < 2 || node.enum || protectedKey('oneOf')) return node
  const values: JSONValue[] = []
  for (const branch of node.oneOf) {
    if (typeof branch !== 'object' || branch.const === undefined) return node
    if (Object.keys(branch).some(key => key !== 'const' && key !== 'type')) return node
    if (branch.type !== undefined && !matchesType(branch.type, branch.const)) return node
    if (values.some(value => equal(value, branch.const))) return node
    values.push(branch.const)
  }
  const { oneOf, ...rest } = node
  const [first, ...tail] = values
  return { ...rest, enum: [first, ...tail] }
})

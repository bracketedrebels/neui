import { equal } from '../equal.js'
import { rewrite } from '../normalize.js'

/** Turns a singleton enum into a constant, preserving existing constraints. */
export const singletonEnumToConst = rewrite(node => {
  if (node.enum?.length !== 1) return node
  const { enum: [value], ...rest } = node
  if (node.const !== undefined && !equal(node.const, value)) return node
  return { ...rest, const: value }
})

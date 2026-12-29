import { mergeParts } from '../conjunction.js'
import { rewrite } from '../normalize.js'

/** Merges compatible simple allOf members, including required lists and numeric bounds. */
export const mergeAllOf = rewrite((node, protectedKey) => {
  if (!node.allOf || protectedKey('allOf')) return node
  const { allOf, ...base } = node
  return mergeParts([base, ...allOf]) ?? node
})

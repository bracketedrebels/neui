import { conjoin } from './conjunction.js'
import { rewrite } from './normalize.js'

/** Removes the selected singleton wrapper while preserving sibling constraints. */
export function unwrap(key: 'oneOf' | 'anyOf') {
  return rewrite((node, protectedKey) => {
    const alternatives = node[key]
    if (alternatives?.length !== 1 || protectedKey(key)) return node
    const { [key]: _, ...base } = node
    return conjoin(base, alternatives[0])
  })
}

import { objectAlternative } from '../alternatives.js'
import { conjoin } from '../conjunction.js'
import { equal } from '../equal.js'
import { rewrite } from '../normalize.js'
import { matchesType } from '../schema.js'
import type { Draft7Schema } from '../schema.js'

/** Selects a conditional branch when its outcome follows from the parent constraints. */
export const simplifyIf = rewrite((node, protectedKey) => {
  const { if: condition, then, else: otherwise, ...base } = node
  if (condition === undefined && then === undefined && otherwise === undefined) return node
  if (['if', 'then', 'else'].some(protectedKey)) return node
  if (condition === undefined) return base
  const matches = constantCondition(node, objectAlternative(node, condition))
  if (matches === undefined) return node
  return conjoin(base, (matches ? then : otherwise) ?? true)
})

type Model = Exclude<Draft7Schema, boolean>

function constantCondition(parent: Model, condition: Draft7Schema): boolean | undefined {
  if (typeof condition === 'boolean') return condition
  const keys = Object.keys(condition)
  if (!keys.length) return true
  if (keys.length === 1 && typeof condition.not === 'boolean') return !condition.not
  if (keys.every(key => key === 'type' || key === 'const' || key === 'enum')) {
    return scalarCondition(parent, condition)
  }
  if (parent.type !== 'object' || (condition.type !== undefined && condition.type !== 'object')) return
  if (keys.some(key => key !== 'type' && key !== 'properties' && key !== 'required')) return

  const required = condition.required ?? []
  let uncertain = required.some(key => !parent.required?.includes(key))
  for (const [key, test] of Object.entries(condition.properties ?? {})) {
    const field = parent.properties?.[key]
    const constraints = typeof field === 'object' && field.$ref === undefined ? field : {}
    const matches = constantCondition(constraints, test)
    const present = parent.required?.includes(key)
    if (matches === false && (present || required.includes(key))) return false
    if (matches !== true) uncertain = true
  }
  return uncertain ? undefined : true
}

function scalarCondition(parent: Model, condition: Model) {
  const values = parent.const !== undefined ? [parent.const] : parent.enum
  if (values?.length) {
    const matches = values.map(value =>
      (condition.type === undefined || matchesType(condition.type, value)) &&
      (condition.const === undefined || equal(condition.const, value)) &&
      (condition.enum === undefined || condition.enum.some(candidate => equal(candidate, value)))
    )
    if (matches.every(Boolean)) return true
    if (!matches.some(Boolean)) return false
    return
  }
  if (condition.const !== undefined || condition.enum !== undefined) return
  if (typeof parent.type !== 'string' || typeof condition.type !== 'string') return
  if (parent.type === condition.type || (parent.type === 'integer' && condition.type === 'number')) return true
  if (parent.type === 'number' && condition.type === 'integer') return
  return false
}

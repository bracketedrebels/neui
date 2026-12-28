import { jsonTypes } from './schema.js'
import type { Draft7Schema } from './schema.js'

/** Projects a type partition onto its object member when the parent requires an object. */
export function objectAlternative(parent: Model, branch: Draft7Schema) {
  return parent.type === 'object' && typeof branch === 'object'
    ? typePartition(branch)?.get('object') ?? branch
    : branch
}

/** Recognizes disjoint alternatives covering all six primitive JSON types. */
export function typePartition(node: Model) {
  if (Object.keys(node).length !== 1 || node.oneOf?.length !== jsonTypes.length) return
  const branches = new Map<Primitive, Model>()
  for (const branch of node.oneOf) {
    if (typeof branch !== 'object' || typeof branch.type !== 'string' || branch.$ref !== undefined) return
    branches.set(branch.type, branch)
  }
  if (jsonTypes.every(type => branches.has(type))) return branches
}

type Model = Exclude<Draft7Schema, boolean>
type Primitive = Extract<Model['type'], string>

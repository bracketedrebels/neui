import {
  compose, constantsToEnum, everything, hoist, hoistCommonProperties, hoistEnum, mergeAllOf, normalize,
  simplifyBooleans, simplifyIf, singletonEnumToConst, traversal, unwrapAnyOf, unwrapOneOf,
} from './index.js'
import type { Draft7Schema, GeneralDraft7Schema, Normalizer, ResolvedSchema, Validator } from './index.js'

declare const validate: Validator<readonly { message: string }[]>
const { define, resolve } = traversal(validate)
const result: 'a' | 'b' | undefined = define({ enum: ['a', 'b'] })
const missing: undefined = define(false)
const route: string[] = resolve({ type: 'string' })('text').branches
// @ts-expect-error A validator must be provided.
traversal()
// @ts-expect-error The validator returns a collection of issues.
traversal(() => () => true)
// @ts-expect-error An integer schema cannot initialize a string.
const invalid: string | undefined = define({ type: 'integer' })

const projected = traversal(validate).debranch({ type: 'array', items: { type: 'number' } })([1])
const compatible: Draft7Schema = projected.model
const path: readonly (string | number)[] = projected.branches[0].path
const decisions: readonly string[] = projected.branches[0].decisions
if (typeof projected.model !== 'boolean') {
  const absent: undefined = projected.model.oneOf
  const child = projected.model.properties?.field
  if (child && typeof child === 'object') {
    const noConditional: undefined = child.if
  }
}
// @ts-expect-error Decision paths cannot be mutated.
projected.branches[0].path.push(1)
// @ts-expect-error The active tree cannot contain a nested alternative.
const unresolved: ResolvedSchema = { type: 'object', properties: { x: { anyOf: [true] } } }

const repaired = traversal(validate).redefine({ enum: ['a', 'b'] })(42)
if (repaired) {
  const value: 'a' | 'b' = repaired.value
  const active: ResolvedSchema = repaired.model
  // @ts-expect-error The value follows the schema even for an invalid edit.
  const number: number = repaired.value
  // @ts-expect-error Branch decisions are immutable.
  repaired.branches[0].decisions.push('else')
}

const discriminator = hoist()({ oneOf: [true, false] })
if (discriminator) {
  const field: Draft7Schema = discriminator.field
  const tag: string | number | boolean | null = discriminator.field.enum[0]
  const target: Draft7Schema | undefined = discriminator.targets.get(tag)
  // @ts-expect-error The cached target table is read-only.
  discriminator.targets.set(false, true)
  // @ts-expect-error Only scalar tags can select a target.
  discriminator.targets.get({})
}

const general: GeneralDraft7Schema = {
  properties: { amount: { minimum: 0 } },
  dependencies: { amount: ['currency'] },
}
const normalized: Draft7Schema = normalize()(general)
traversal(validate).resolve(normalized)
const scalar: false = normalize()(false)
const mixed: Draft7Schema = normalize()({ type: ['number', 'string'], minimum: 0, minLength: 5 })
if (typeof mixed !== 'boolean') {
  const branch: Draft7Schema | undefined = mixed.oneOf?.[0]
}
// @ts-expect-error The input must use a Draft-07 type name.
normalize()({ type: 'date' })
// @ts-expect-error A numeric bound must still be a number.
normalize()({ minimum: 'zero' })

const allSteps: Normalizer = everything
const prepared: Draft7Schema = normalize(everything)(general)
const processed: Draft7Schema = everything(normalized)
// @ts-expect-error General schemas need discrimination before calling everything directly.
everything(general)
const steps: readonly Normalizer[] = [
  singletonEnumToConst, hoistCommonProperties, hoistEnum, constantsToEnum, simplifyBooleans,
  mergeAllOf, unwrapOneOf, unwrapAnyOf, simplifyIf,
]
const run = normalize(...steps)
const fromGeneral: Draft7Schema = run(general)
const fromStrict: Draft7Schema = run(normalized)
const finalStep = () => ({ type: 'string', const: 'done' } as const)
const exact: 'done' = normalize(mergeAllOf, finalStep)(true).const
const composed: Normalizer = compose(unwrapAnyOf, simplifyIf, unwrapOneOf)
const exactComposed: 'done' = normalize(composed, finalStep)(general).const
const fixed = [mergeAllOf, finalStep] as const
const exactSpread: 'done' = normalize(...fixed)(general).const
const empty: true = normalize()(true)
// @ts-expect-error A list of normalizers must be spread into separate arguments.
normalize(steps)
normalize(schema => {
  const input: Draft7Schema = schema
  return input
})(general)
// @ts-expect-error A normalizer must return a discriminated schema.
normalize(() => ({ minimum: 0 }))
// @ts-expect-error A normalizer must handle every Draft-07 schema, including booleans.
normalize((schema: { type: 'number' }) => schema)
// @ts-expect-error The input belongs to the second call.
normalize({ type: 'number' })
// @ts-expect-error An asynchronous operation cannot be part of a synchronous pipeline.
normalize(async (schema: Draft7Schema) => schema)
// @ts-expect-error A composed operation only accepts already discriminated schemas.
composed({ minimum: 0 })

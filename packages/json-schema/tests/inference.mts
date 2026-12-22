import type { Draft7Schema, Satisfies } from '@neui-tools/json-schema'

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false
type Expect<T extends true> = T

type BooleanSchemas = [Expect<Equal<Satisfies<true>, unknown>>, Expect<Equal<Satisfies<false>, never>>]
type Primitives = Expect<Equal<Satisfies<{ type: ['string', 'integer', 'boolean', 'null'] }>, string | number | boolean | null>>
type Empty = Expect<Equal<Satisfies<{}>, unknown>>
type Widened = Expect<Equal<Satisfies<Draft7Schema>, unknown>>
type Enum = Expect<Equal<Satisfies<{ type: 'string'; enum: ['a', 'b', 1] }>, 'a' | 'b'>>
type Const = Expect<Equal<Satisfies<{ const: readonly [1, { readonly ok: true }] }>, [1, { ok: true }]>>
type MutuallyExclusive = Expect<Equal<Satisfies<{ type: 'string'; const: 1 }>, never>>
type All = Expect<Equal<Satisfies<{ allOf: [{ enum: [1, 2, 3] }, { anyOf: [{ const: 2 }, { const: 3 }] }] }>, 2 | 3>>
type Alternatives = Expect<Equal<Satisfies<{ type: 'number'; oneOf: [{ const: 1 }, { const: 2 }, false, { const: 'no' }] }>, 1 | 2>>
type IfTrue = Expect<Equal<Satisfies<{ if: true; then: { const: 'yes' }; else: false }>, 'yes'>>
type IfFalse = Expect<Equal<Satisfies<{ if: false; then: false; else: { const: 'no' } }>, 'no'>>
type IfBoth = Expect<Equal<Satisfies<{ if: { type: 'string' }; then: { const: 'yes' }; else: { const: 1 } }>, 'yes' | 1>>
type NegateAll = Expect<Equal<Satisfies<{ not: true }>, never>>

const form = {
  type: ['object', 'null'],
  additionalProperties: false,
  required: ['id'],
  properties: {
    id: { type: 'integer' },
    name: { type: 'string', default: 'Unknown' },
    data: { $ref: '#/definitions/a~1b~0c' },
    forbidden: false,
  },
  definitions: { 'a/b~c': { type: 'array', items: { type: 'boolean' } } },
} as const satisfies Draft7Schema
type Form = Satisfies<typeof form>
const nullable: Form = null
const minimal: Form = { id: 1 }
const full: Form = { id: 1, name: 'Alice', data: [true, false] }
// @ts-expect-error id is required.
const missing: Form = { name: 'Alice' }
// @ts-expect-error Nested reference resolves to boolean items.
const wrongRef: Form = { id: 1, data: [1] }
// @ts-expect-error The schema is closed.
const extra: Form = { id: 1, extra: true }
// @ts-expect-error false forbids the property.
const forbidden: Form = { id: 1, forbidden: true }

type RequiredWithoutProperties = Satisfies<{ type: 'object'; required: ['id'] }>
const undeclaredRequired: RequiredWithoutProperties = { id: null, extra: true }
// @ts-expect-error Required keys are enforced even without properties.
const undeclaredMissing: RequiredWithoutProperties = {}
type Map = Satisfies<{ type: 'object'; additionalProperties: { type: 'number' } }>
const map: Map = { a: 1 }
// @ts-expect-error The value must match additionalProperties.
const wrongMap: Map = { a: 'x' }
const open: Satisfies<{ type: 'object'; properties: { label: { type: 'string' } }; additionalProperties: { type: 'number' } }> =
  { label: 'x', score: 1 }
// @ts-expect-error A closed object with no properties accepts only an empty object.
const closed: Satisfies<{ type: 'object'; additionalProperties: false }> = { b: 1 }
const pattern: Satisfies<{ type: 'object'; patternProperties: { '^x': { type: 'number' } }; additionalProperties: false }> = { x1: 1 }

type Tuple = Satisfies<{ type: 'array'; items: [{ type: 'string' }, { type: 'number' }]; additionalItems: false }>
type TuplePrefixes = Expect<Equal<Tuple, [] | [string] | [string, number]>>
type TupleRest = Satisfies<{ type: 'array'; items: [{ type: 'string' }]; additionalItems: { type: 'boolean' }; minItems: 2 }>
const rest: TupleRest = ['first', true, false]
// @ts-expect-error minItems requires the first rest item.
const shortTuple: TupleRest = ['first']
// @ts-expect-error Additional items are booleans.
const wrongRest: TupleRest = ['first', 1]
type Bounded = Expect<Equal<Satisfies<{ type: 'array'; items: { type: 'string' }; minItems: 1; maxItems: 2 }>, [string] | [string, string]>>
type EmptyArray = Expect<Equal<Satisfies<{ type: 'array'; items: false }>, []>>
type ImpossibleArray = Expect<Equal<Satisfies<{ type: 'array'; items: [false]; minItems: 1 }>, never>>
type Homogeneous = Satisfies<{ type: 'array'; items: { type: 'number' }; additionalItems: false }>
type HomogeneousNumber = Expect<Equal<Homogeneous, number[]>>

type RefSiblings = Expect<Equal<Satisfies<{
  $ref: '#/definitions/value'
  type: 'number'
  definitions: { value: { const: 'ref' } }
}>, 'ref'>>
type External = Expect<Equal<Satisfies<{ $ref: 'external.json' }>, unknown>>
type Missing = Expect<Equal<Satisfies<{ $ref: '#/definitions/missing' }>, unknown>>
type Cycle = Expect<Equal<Satisfies<{ $ref: '#' }>, unknown>>
type Recursive = Satisfies<{
  type: 'object'
  required: ['id']
  properties: { id: { type: 'number' }; next: { $ref: '#' } }
}>
const recursive: Recursive = { id: 1, next: { id: 2, next: { id: 3 } } }
// @ts-expect-error The first expansion enforces the referenced shape.
const wrongRecursive: Recursive = { id: 1, next: { id: '2' } }

type Rebased = Satisfies<{
  $id: 'https://example.com/root'
  type: 'object'
  required: ['plain', 'rebased', 'percent']
  properties: {
    plain: { $ref: '#/definitions/value' }
    rebased: { $id: 'other'; $ref: '#/definitions/value' }
    percent: { $ref: '#/definitions/%76alue' }
  }
  definitions: { value: { type: 'number' }; '%76alue': { type: 'number' } }
}>
type PlainPointer = Expect<Equal<Rebased['plain'], number>>
type RebasedPointer = Expect<Equal<Rebased['rebased'], unknown>>
type PercentEncodedPointer = Expect<Equal<Rebased['percent'], unknown>>
const variableMax: Satisfies<{ type: 'array'; maxItems: 0 | 1; items: { type: 'number' } }> = [0]

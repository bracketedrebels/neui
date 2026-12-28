import { everything } from '@neui-tools/json-schema/normalizers/everything'
import { singletonEnumToConst } from '@neui-tools/json-schema/normalizers/singletonEnumToConst'
import type { Draft7Schema, Normalizer } from '@neui-tools/json-schema'

const valid = [
  true, false,
  {
    $id: 'https://example.com/schema',
    $schema: 'http://json-schema.org/draft-07/schema#',
    $comment: 'metadata',
    title: 'Field',
    description: 'Optional',
    default: { enabled: true },
    examples: [1, null],
    readOnly: true,
    writeOnly: false,
    format: 'custom',
    definitions: { name: { type: 'string' } },
    allOf: [true],
    anyOf: [true],
    oneOf: [false, true],
    not: false,
    if: true,
    then: { $ref: '#/definitions/name' },
    else: false,
  },
  { type: 'number', multipleOf: 2, minimum: 0, maximum: 10, exclusiveMinimum: -1, exclusiveMaximum: 11 },
  { type: 'integer', minimum: 0 },
  { type: 'string', minLength: 1, maxLength: 5, pattern: '^a', contentMediaType: 'text/plain', contentEncoding: 'base64' },
  { type: 'array', items: [{ type: 'string' }], additionalItems: false, minItems: 1, maxItems: 3, uniqueItems: true, contains: true },
  {
    type: 'object',
    properties: { id: { type: 'integer' } },
    required: ['id'],
    minProperties: 1,
    maxProperties: 3,
    patternProperties: { '^x': true },
    additionalProperties: false,
    dependencies: { id: ['name'], name: { type: 'object', required: ['id'] } },
    propertyNames: { type: 'string', minLength: 1 },
  },
  { type: 'null' },
  { type: 'boolean' },
  { type: ['object', 'string', 'integer', 'array'], minimum: 0, properties: {}, pattern: '', items: true },
  { type: ['null', 'boolean', 'integer', 'number', 'array', 'string', 'object'], minimum: 0, properties: {}, pattern: '', items: true },
  { type: ['number', 'null'], minimum: 0 },
] as const satisfies readonly Draft7Schema[]

declare const schema: Exclude<Draft7Schema, boolean>
if (schema.type === 'object') {
  const name = schema.properties?.name
  const forbidden: undefined = schema.minimum
}
if (schema.type === 'string') {
  const pattern: string | undefined = schema.pattern
  const forbidden: undefined = schema.items
}

// @ts-expect-error Objects own properties.
const stringWithProperties = { type: 'string', properties: {} } satisfies Draft7Schema
const booleanWithMinimum = { type: 'boolean', minimum: 0 } as const
// @ts-expect-error Incompatible keywords are rejected even through a variable.
const viaVariable: Draft7Schema = booleanWithMinimum
// @ts-expect-error Untyped schemas accept only common keywords.
const withoutType = { properties: {} } satisfies Draft7Schema
// @ts-expect-error A type list needs the matching type for every keyword group.
const withoutObject = { type: ['array', 'string'], items: true, properties: {} } satisfies Draft7Schema
// @ts-expect-error A type list needs a numeric type for numeric keywords.
const withoutNumber = { type: ['null', 'string'], minimum: 0 } satisfies Draft7Schema
// @ts-expect-error Empty type lists are invalid.
const emptyType = { type: [] } satisfies Draft7Schema
// @ts-expect-error Invalid nested schemas are rejected.
const nested = { type: 'object', properties: { value: { type: 'array', minLength: 1 } } } satisfies Draft7Schema
// @ts-expect-error Invalid nested schemas are rejected inside combinators too.
const nestedInBranch = { if: { type: 'number', required: ['x'] } } satisfies Draft7Schema
// @ts-expect-error Definitions contain strict schemas.
const nestedInDefinition = { definitions: { x: { type: ['number'], contains: true } } } satisfies Draft7Schema
// @ts-expect-error Draft-07 uses a numeric exclusiveMinimum.
const oldExclusiveMinimum = { type: 'number', exclusiveMinimum: true } satisfies Draft7Schema
// @ts-expect-error prefixItems belongs to a later draft.
const laterDraft = { type: 'array', prefixItems: [true] } satisfies Draft7Schema
// @ts-expect-error Subschema lists must be nonempty.
const emptyAll = { allOf: [] } satisfies Draft7Schema
// @ts-expect-error Tuple item schemas must be nonempty.
const emptyItems = { type: 'array', items: [] } satisfies Draft7Schema
// @ts-expect-error Enum must list at least one value.
const emptyEnum = { enum: [] } satisfies Draft7Schema
// @ts-expect-error JSON values exclude functions.
const invalidDefault = { default: () => 1 } satisfies Draft7Schema

const allSteps: Normalizer = everything
const fromSubpath: Normalizer = singletonEnumToConst

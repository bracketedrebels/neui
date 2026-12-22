# Draft-07 schemas and data inference

Describe a schema with `Draft7Schema` and infer its data type with `Satisfies`. Type-only imports add no runtime code. The same entry point exports `traversal` for selecting branches and generating initial values.

```ts
const account = {
  type: ['object', 'null'],
  additionalProperties: false,
  required: ['id'],
  properties: {
    id: { type: 'integer' },
    role: { enum: ['reader', 'editor'] },
    enabled: { type: 'boolean', default: true },
  },
} as const satisfies Draft7Schema

type Account = Satisfies<typeof account>
// { id: number; role?: 'reader' | 'editor'; enabled?: boolean } | null
```

Keep the schema literal with `as const satisfies Draft7Schema` so inference can use the actual property names, required keys, and literal values. A `default` preserves the optionality specified by `required`.

## Authoring schemas

An explicit scalar `type` enables that type's keyword group. A nonempty tuple of types enables the combined groups in any order. Schemas without `type` accept shared keywords such as `$ref`, `format`, `enum` and `allOf`. Declare `type: 'object'` before adding `properties`. The same rules apply to nested schemas. Boolean schemas are supported.

The schema type checks keyword applicability and value shapes. A Draft-07 validator can also check assertions about the schema itself, such as a positive `multipleOf` and distinct entries in `type`. See the [Draft-07 validation specification](https://json-schema.org/draft-07/draft-handrews-json-schema-validation-01).

## Inferred data

- `true` maps to `unknown`, `false` to `never`, and `integer` to TypeScript's `number`.
- `const` and `enum` preserve literal values. `allOf` intersects data shapes. `anyOf` and `oneOf` produce unions, with overlapping `oneOf` alternatives permitted by the type.
- Objects infer required and optional properties. Closed objects rely on TypeScript's structural typing and excess-property checks on fresh literals. An index signature for schema-valued `additionalProperties` includes the value types of declared properties too. Pattern keys widen the index signature to `unknown`.
- Arrays infer homogeneous items and positional tuples with optional suffixes and additional items. Literal `minItems` and `maxItems` from 0 through 16 contribute to the inferred length.
- Local JSON Pointer references such as `#/definitions/Account` resolve against the root schema, with `~0` and `~1` decoded. Reference siblings are ignored according to Draft-07. References to other documents, anchors, URI rebasing via nested `$id`, percent escapes, missing locations and repeated references on a recursive path widen to `unknown` when they cannot be resolved.
- Conditionals preserve both possible shapes for non-boolean conditions. General negation, numeric bounds, string patterns and formats, dependencies, and array uniqueness are runtime constraints. Use a Draft-07 validator when checking incoming JSON.

## Selecting branches and generating values

Pass a synchronous `Validator` to `traversal`. It receives a schema and returns a function that checks a value. An empty list means success. The caller chooses the format of each issue.

```ts
declare const validate: Validator
const { resolve, define } = traversal(validate)
const schema = {
  oneOf: [{ type: 'string', default: 'draft' }, { type: 'integer' }],
} as const satisfies Draft7Schema

const initial = define(schema) // string | number | undefined
const select = resolve(schema)
const { model, branches } = select(42) // integer, ['oneOf:1']
```

Use `resolve` with validated data. It selects the first matching alternative in each `oneOf` or `anyOf`, follows conditionals and merges applicable constraints. It throws if no alternative matches. Treat schemas and resolved models as immutable because the traversal reuses models across calls.

`define` tries defaults, constants, enumerated values and generated candidates. It returns the first value accepted by the supplied validator. An exhausted search returns `undefined`, even when a valid value might exist. For example, the generator does not synthesize arbitrary strings from patterns. A valid `null` is preserved.

## Development

Use Node.js 24 and run `npm ci` to install dependencies. Run `npm run build` to emit JavaScript and declarations into `dist`. Run `npm test` for runtime behavior, `npm run typecheck` for inference and API checks, and `npm run test:pack` to install and verify the npm archive in an isolated project.

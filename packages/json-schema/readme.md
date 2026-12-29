# Draft-07 schemas and data inference

Run from the application directory containing `package.json` with Node.js 24+ and npm.

```sh
npx neuicli add json-schema
```

The CLI adds the requested packages to `dependencies` and leaves configuration files unchanged.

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

## Normalize a Draft-07 schema

Use `normalize` to turn a valid `GeneralDraft7Schema` into a `Draft7Schema` for traversal. Each alternative carries the constraints for one type.

```ts
const input: GeneralDraft7Schema = {
  type: ['number', 'string'],
  minimum: 0,
  minLength: 5,
}

const prepare = normalize(everything)
const schema = prepare(input)
// { oneOf: [{ type: 'number', minimum: 0 }, { type: 'string', minLength: 5 }] }
```

Build the pipeline once and call it with either a general or a discriminated schema. Every call starts with discrimination, then runs the chosen steps from left to right. Use `normalize()` for discrimination alone. For a list assembled at runtime, spread the steps into the call with `normalize(...steps)`.

Use `everything` to run all built-in steps once in dependency order. It converts singleton enums to constants, simplifies boolean operands, unwraps single alternatives, resolves known conditions and merges compatible intersections. It then lifts common object constraints, projects the discriminator enum and collects constant choices. Call `everything(schema)` directly when the input is already a `Draft7Schema`.

A `Normalizer` takes a `Draft7Schema` and returns a `Draft7Schema`. Use `compose` to group steps for an already discriminated schema. Each custom step receives the whole document once. The built-in steps visit nested schemas before their parents. A fixed sequence of steps retains the return type of the last step. A dynamic list returns `Draft7Schema`.

With a single declared type, normalization drops inapplicable keywords. For example, `{ type: 'number', minimum: 0, minLength: 5 }` becomes `{ type: 'number', minimum: 0 }`. When both `number` and `integer` are present, the number branch covers both so a whole number matches only once.

Without `type`, a type-specific constraint leaves other JSON types valid. For `{ minimum: 0 }`, the number branch carries the bound and the other five types have unrestricted branches. Schemas with only common keywords keep their structure.

Shared constraints and annotations stay on the parent. If the parent already has `oneOf`, the type alternatives use `anyOf`. When both are occupied, a new `oneOf` group joins the existing constraints in `allOf`.

Normalization visits Draft-07 subschemas recursively and preserves instance data and extension payloads. Local JSON Pointers follow moved targets. If an inactive keyword contains a referenced subschema, the target moves to `definitions`. References to other documents stay intact. Validate untrusted input against the Draft-07 meta-schema before normalizing it.

### Choose the steps

Import each step from its own `normalizers/<name>` entry or use the named exports at the package root.

- `singletonEnumToConst` turns `enum: ['card']` into `const: 'card'`. Run it before `hoistEnum` to recognize singleton enums as tags.
- `hoistCommonProperties` promotes identical properties and common required names from object alternatives. Closed branches keep local property declarations so they continue to accept those names.
- `hoistEnum` adds an enum to the shared required tag of object alternatives in `oneOf`. Each branch keeps its constant and other constraints. A closed parent must already declare the tag. Tags whose parent property is a local reference target are left unchanged.
- `constantsToEnum` turns `oneOf: [{ const: 'red' }, { const: 'blue' }]` into `enum: ['red', 'blue']`. Duplicate values, labeled choices and additional branch constraints keep their original alternatives.
- `simplifyBooleans` removes neutral operands and evaluates boolean combinations. For instance, `oneOf: [true, { type: 'string' }]` becomes `{ not: { type: 'string' } }`.
- `mergeAllOf` combines simple constraints such as required keys, disjoint properties and compatible bounds. It keeps complex alternatives and intersections that would change the scope of `additionalProperties` or `additionalItems`.
- `unwrapOneOf` and `unwrapAnyOf` remove a single alternative wrapper. Sibling constraints still apply. When two constraints cannot share a keyword, they remain separate in `allOf`.
- `simplifyIf` chooses a statically known branch, including boolean conditions, an empty schema and a type test decided by the parent's type. It also checks whether a parent constant or enumeration determines a value test, including tests on object properties. It keeps conditions whose outcome depends on an optional field being present.

For a smaller pipeline, use `normalize(singletonEnumToConst, hoistEnum)`. To add a custom step after all built-ins, use `normalize(everything, customStep)`.

The simplifiers retain wrappers when local references point into them. Each step runs once. Place a step later in the list if it needs the output of another step.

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

## Project a value's active schema

Use `resolve` for one data location. Use `debranch` for the whole tree of declared properties and array positions. Both operations accept an already validated value and use the same branch selection rules.

```ts
const { debranch } = traversal(validate)
const project = debranch({
  type: 'object',
  properties: {
    entries: { type: 'array', items: { oneOf: [{ type: 'string' }, { type: 'number' }] } },
  },
})

const { model, branches } = project({ entries: [42, 'draft'] })
// model.properties.entries.items is [{ type: 'number' }, { type: 'string' }]
// branches is [
//   { path: ['entries', 0], decisions: ['oneOf:1'] },
//   { path: ['entries', 1], decisions: ['oneOf:0'] },
// ]
```

Each `BranchPoint` groups the decisions at one location in traversal order. The root path is `[]`. Property names stay strings and array indices stay numbers. Merging `allOf` alone adds no decision.

`ResolvedSchema` describes a view for the current value. Composition is removed along `properties`, `items` and tuple tails. An absent property whose schema needs resolution is omitted. Arrays with dynamic items become closed positional tuples for the current elements, with `items: false` for an empty array. Static subtrees retain their references. Treat input and output schemas as immutable.

Keep the original schema for validation, inserting items or switching branches. Project again after changing the value. The traversal does not dereference `$ref` or expand other validation keywords such as `patternProperties`, `additionalProperties`, `contains` or `not`. An unmatched alternative at a visited location throws just as it does in `resolve`.

## Inspect an object discriminator

Use `hoist` to discover the possible values of a shared property before selecting a branch. It works without a validator. Pass the original schema to validation and traversal.

```ts
const delivery = {
  oneOf: [
    {
      type: 'object', title: 'Local file',
      properties: { kind: { const: 'file' }, path: { type: 'string' } },
      required: ['kind', 'path'],
    },
    {
      type: 'object', title: 'Remote host',
      properties: { kind: { const: 'host' }, port: { type: 'integer', default: 443 } },
      required: ['kind', 'port'],
    },
  ],
} as const satisfies Draft7Schema

const lookup = hoist(delivery)
const tag = lookup(delivery)
if (tag) {
  // tag.key is 'kind' and tag.field.enum is ['file', 'host']
  const title = tag.titles.get('host') // 'Remote host'
  const target = tag.targets.get('host') // original constraints with oneOf narrowed to the host branch
}
```

The lookup returns a `Discriminator` or `undefined`. It inspects object alternatives in `oneOf` and chooses the first property in the first branch that is required throughout and has distinct scalar constants. The parent can supply the requirement. The lookup skips read-only tags, fixed or forbidden parent properties and parent enumerations that exclude a tag. It keeps `false`, `0`, `'0'` and `null` distinct. It does not infer a discriminator from `anyOf`, resolve references or check whether every target is satisfiable.

The field inherits the parent title and description unless the property overrides them. Its enumeration follows branch order. Only titled branches contribute to `titles`. The lookup preserves the input schema, including the original constants. Treat inputs and results as immutable. Each lookup caches results by schema identity. Use `hoist()` for lazy discovery or pass a root to prime the cache. Either form accepts new nodes later.

## Repair an edit after a branch change

Use `redefine` when an edit selects a different branch while some fields still belong to the previous one. Pass the original schema and the proposed data. Check for `undefined` before committing a change.

```ts
const update = traversal(validate).redefine({
  oneOf: [
    {
      type: 'object',
      properties: { kind: { const: 'local' }, path: { type: 'string' } },
      required: ['kind', 'path'],
      additionalProperties: false,
    },
    {
      type: 'object',
      properties: { kind: { const: 'remote' }, port: { type: 'integer', default: 443 } },
      required: ['kind', 'port'],
      additionalProperties: false,
    },
  ],
})
const result = update({ kind: 'remote', path: '/draft' })
// result?.value is { kind: 'remote', port: 443 }
// result?.branches is [{ path: [], decisions: ['oneOf:1'] }]
```

A valid edit keeps its reference. For an invalid edit, traversal follows matching alternatives and evaluates conditions against the edit. If no alternative matches, required properties with primitive `const` values shared as keys by all alternatives must identify exactly one candidate. Unknown or ambiguous tags fail. Use `undefined` as the entire edit to initialize with `define`.

Repair visits existing properties, required keys and array positions up to at least `minItems`. It reuses valid subtrees, calls `define` for missing values and incompatible leaves, and drops undeclared keys in closed objects without pattern properties. It does not truncate arrays or search arbitrary combinations of constraints. A failed repair or final validation returns `undefined`. Validator exceptions propagate. On success, `model` and `branches` come from `debranch` on the returned value. Treat shared values as immutable.

## Development

Use Node.js 24 and run `npm ci` to install dependencies. Run `npm run build` to emit JavaScript and declarations into `dist`. Run `npm test` for runtime behavior, `npm run typecheck` for inference and API checks, and `npm run test:pack` to install and verify the npm archive in an isolated project.

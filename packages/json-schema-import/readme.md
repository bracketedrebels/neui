# Import Draft-07 schemas from YAML

Import a schema as a normalized literal in TypeScript and as the same object in Vite. Both integrations run `normalize(everything)` during development and builds. The application receives the resulting data without a YAML parser or a normalization pass.

## Installation

Use Node.js 24+, npm, TypeScript 7.1–7.x and Vite 7.2–7.x or 8.x. Run the command in the application directory containing `package.json`, including when the application belongs to an npm workspace.

```sh
npx neuicli add json-schema-import json-schema
```

The installer adds the importer to development dependencies and the schema library to application dependencies. It registers the Vite plugin and adds a top-level `contentMappers` entry in `tsconfig.app.json` or `tsconfig.json`. For shared, inherited or ambiguous configurations, follow the printed instructions. Preserve other entries in both arrays.

Run the compiler with explicit permission for external code. In VS Code, trust the workspace and allow the mapper for the TypeScript 7 extension.

```sh
npx tsc --runExternalCode --noEmit -p tsconfig.app.json
```

Use `tsconfig.json` if the project has a single configuration. Include the flag in CI and type-check scripts.

## Import a schema

Save the following as `order.schema.yaml`. The same rules apply to `.schema.yml`. Other YAML files and Vite requests such as `?raw` keep their usual handling.

```yaml
type: object
required: [status]
properties:
  status:
    oneOf:
      - const: draft
      - const: published
```

```ts
import order from './order.schema.yaml'
import type { Satisfies } from '@neui-tools/json-schema'

type Order = Satisfies<typeof order>
const initial: Order = { status: 'draft' }
```

The imported schema has `properties.status.enum` typed as `readonly ['draft', 'published']`. The inferred data type requires a status with one of those two values.

## Checks and limits

Use one JSON-compatible YAML document with unique string keys, finite numbers and no aliases. The importer checks Draft-07 syntax and resolves local JSON Pointers such as `#/definitions/address` within the document. External references and named anchors are rejected.

The importer rejects proven contradictions in the root and explicit alternatives, including empty numeric and length ranges, impossible required fields and incompatible constant choices. A numeric range without a numeric type still admits non-numeric values. An optional property can forbid every value while allowing the property to be absent.

The checks cover common contradictions. Keep validating user data at runtime for constraints such as bounds, patterns and overlapping alternatives. A TypeScript `number` can still fall outside the schema's range.

For programmatic checks, `checkSchema(input)` returns issues with a JSON Pointer `path` and a `message`. The root pointer is an empty string. `prepare(input)` returns the same `issues` and includes the normalized `schema` on success. Both take parsed JSON values.

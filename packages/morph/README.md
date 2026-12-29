# Controlled React forms from JSON Schema

A Draft-07 schema describes the data. A pipeline of React components decides which fields to visit, how to present them, and where to handle changes. The parent owns the current value and errors.

## Installation

Run from the application directory containing `package.json` with Node.js 24+ and npm.

```sh
npx neuicli add morph
```

The CLI adds the requested packages to `dependencies` and leaves configuration files unchanged.

Use matching versions of React and React DOM (19.x or 18.x from 18.0.1). TypeScript declarations are included. No Vite plugin or stylesheet is required. In the examples, `create` is the default export and `field` is the named export `module`.

## A controlled quantity

```tsx
import { useState } from 'react'

const { configure, predicate, validate } = create()({
  type: 'integer', minimum: 1, maximum: 6,
})
const root = predicate(pathEq(''))
const Form = configure(
  field(root)(({ Next }) => props => (
    <fieldset>
      <legend>Tickets</legend>
      <Next {...props} />
      {props.errors.length > 0 && <p role="alert">Choose 1–6 tickets.</p>}
    </fieldset>
  )),
  field(root)(() => ({ value, onChange }) => (
    <button onClick={() => onChange({ _tag: 'Right', right: value + 1 })}>
      Add one ({value} selected)
    </button>
  ))
)

type Props = Parameters<typeof Form>[0]

function Tickets() {
  const [value, setValue] = useState(2)
  const [errors, setErrors] = useState<NonNullable<Props['errors']>>([])
  return <Form value={value} errors={errors} onChange={change => {
    if (change._tag === 'Left') return setErrors(change.left)
    setErrors([])
    setValue(change.right)
  }} />
}
```

Create the component outside the parent render so its identity stays stable. Supply an initial value that satisfies the schema. Each proposed value is checked before it reaches the parent. A successful `Right` preserves references to unchanged subtrees. A `Left` carries pairs of paths and messages. Keep incomplete input in local component state if needed.

## Pipeline

- `predicate(pathEq(''))` selects the root. A dotted path such as `customer.name` selects a property. A literal schema gives TypeScript enough information to check paths and infer values. Typed wildcard paths into arrays are unsupported.
- `module(test)(factory)` creates a step. Factories receive `Next`, `Restart`, `validate` and `logger`. The first matching step decides whether to continue. An exhausted chain renders nothing.
- `<Next {...props} />` continues with the remaining steps. It keeps the supplied change handler. `<Restart {...props} />` starts at the first step and checks changes against the supplied schema. For a child, provide its schema, absolute path, value and a handler that reconstructs its parent.
- `validate(schema)(value)` returns issues. Ajv is the default. The named settings `validate`, `logger` and `fabricate` customize validation, logging and renderer creation.
- The application chooses when to generate initial values, resolve schema alternatives or store snapshots. The core never selects a layout.

## Optional modules

For an invoice addressed to a person or a company, use two `oneOf` alternatives with distinct `const` values for `kind`. Both can share a `name` field. Install `@neui-tools/morph-branching` and `@neui-tools/json-schema`, then put `branching(traversal(validate).resolve)` and `drafts()` before the controls in `configure`. Switch by proposing a complete valid recipient through `onChange`. Omit `drafts()` to use the proposed name on every switch.

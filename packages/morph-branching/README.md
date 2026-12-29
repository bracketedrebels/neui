# Schema alternatives and draft snapshots

Run from the application directory containing `package.json` with Node.js 24+ and npm.

```sh
npx neuicli add morph morph-branching json-schema
```

The CLI adds the requested packages to `dependencies` and leaves configuration files unchanged.

Use matching versions of React and React DOM (19.x or 18.x from 18.0.1). Import the named exports `branching` and `drafts` from the extension.

```tsx
import create, { module as field } from '@neui-tools/morph'
import { traversal } from '@neui-tools/json-schema'

const schema = { oneOf: [{ type: 'integer' }, { type: 'string' }] } as const
const { configure, validate } = create()(schema)
const { resolve } = traversal(validate)
const Form = configure(
  branching(resolve),
  drafts(),
  field(() => true)(() => ({ value, onChange }) => (
    <button onClick={() => onChange({
      _tag: 'Right', right: typeof value === 'string' ? 0 : 'New text',
    })}>
      Switch from {String(value)}
    </button>
  ))
)
```

Render the form with a valid value and accept successful changes in the parent. Starting with `42`, switch to text and back. The number returns to `42` even though the button proposes `0`.

The first module selects the active schema before field renderers run. The second keeps independent snapshots by absolute node path and ancestor choices. Place both before the root renderer. Omit `drafts()` to use each proposed value directly. Each mounted form has its own history. Unmounting it discards that history.

Supply a complete valid value to switch branches. Invalid changes pass through validation without replacing the snapshot. Rendering a child through `Restart` inside the same React tree preserves the ancestor choices.

## Switching by discriminator

For an invoice, give each object in `oneOf` a required `kind` with a distinct `const` and a required string `name`. Start with `{ kind: 'person', name: 'Ada' }`. Propose `{ kind: 'company', name: '' }` and enter a company name. Proposing `{ kind: 'person', name: '' }` now restores Ada. Switching back restores the company name. Keep the form mounted and send the complete object through the wrapped `onChange` so both modules see the transition.

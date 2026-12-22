# Form pipelines

Read these guidelines before changing the core.

## TypeScript and React

- Keep strict compiler settings. Use generics or narrow `unknown`. Avoid `any` and `@ts-ignore`.
- Use `type` aliases for props and unions. Reserve interfaces for extension.
- Use `import type` for types.
- Use function components, hooks and the automatic JSX runtime. Type props directly and avoid `React.FC`.

## Code style

- Prefer functional, reactive composition. Compose small pure functions and use point-free expressions where readable, e.g. `map(double)`.
- Express transformations as declarative pipelines. Use the existing functional toolkit (`fp-ts` in the core) and stream operators when working with event streams.
- Prefer array methods, composition and recursion. Use `for`, `while`, `let` or `var` only for a substantial measured performance benefit. Document that benefit at the call site.
- Prefer simple ternaries. Extract complex decisions into named pure functions.
- Keep bindings immutable. Use `const` and immutable updates that preserve unchanged references.
- Prefer evocative one-word names when context makes their meaning clear. Avoid cryptic abbreviations. Use descriptive multiword names where they clarify a public API.
- Use two spaces, single quotes and no semicolons. Follow the local Prettier configuration.
- Comment only non-obvious intent. Remove commented-out code.

## Source layout

- `src/core` prepares form nodes and composes renderers. `src/index.tsx` exposes the core functions.
- Keep optional modules outside the core and its public exports.
- Keep documentation, runtime tests and type fixtures with their entry points.

## Tooling

Use Node.js 24 and the workspace lockfile. TypeScript emits ESM and declarations. Run builds and tests only when requested.

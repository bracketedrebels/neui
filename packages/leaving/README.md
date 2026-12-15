# @neui-tools/leaving

Animate a React element as it unmounts using ordinary conditional JSX and Tailwind CSS. A Vite transform keeps the original DOM node mounted until its CSS transitions finish. No extra DOM wrapper is inserted.

[Interactive examples](https://bracketedrebels.github.io/neui/?path=/docs/utilities-leaving--docs) · [Source and issues](https://github.com/bracketedrebels/neui) · [Changelog](https://github.com/bracketedrebels/neui/blob/main/packages/leaving/CHANGELOG.md)

## Install

Use React 17–19, Vite 7.2–7.x or 8.x, and Tailwind CSS 4 with the Tailwind Vite integration. Run this command with Node.js 24+ and npm in the Vite application directory containing `package.json`.

```sh
npx @neui-tools/cli add leaving
```

The CLI adds `@neui-tools/leaving` to `dependencies`, registers `neuiLeaving()` in Vite and imports `@neui-tools/leaving/tailwind.css` after Tailwind in your Tailwind v4 stylesheet. For shared or ambiguous configurations, follow the manual steps printed by the CLI.

### Check the configuration

Use these snippets to verify the existing entries. Add only missing entries.

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { neuiLeaving } from '@neui-tools/leaving/vite'

export default defineConfig({
  plugins: [tailwindcss(), neuiLeaving()],
})
```

Use `"jsx": "react-jsx"` in your app’s `tsconfig.json` for the automatic JSX runtime.

```css
/* Import this stylesheet in your application entry. */
@import "tailwindcss";
@import "@neui-tools/leaving/tailwind.css";
```

## Fade a notice

```tsx
export function Notice({ open }: { open: boolean }) {
  return <section>
    {open && <p className="transition-opacity duration-200 starting:opacity-0 leaving:opacity-0 motion-reduce:transition-none">
      Changes saved
    </p>}
  </section>
}
```

Use Tailwind's `starting:` variant for entry and `leaving:` for exit. Reopening while the element is leaving cancels removal and preserves its ref and DOM identity.

## Collapse and keyed lists

```tsx
{open && <div className="neui-collapse-block duration-300">
  <div className="min-h-0 overflow-clip">{children}</div>
</div>}

{rows.map(row => <li key={row.id} className="transition-opacity duration-200 leaving:opacity-0 motion-reduce:transition-none">
  {row.label}
</li>)}
```

The block and inline presets animate a single grid track and opacity. Use one shrinkable child. For horizontal disclosure use `neui-collapse-inline` with `min-w-0 overflow-clip`. Both presets respect reduced motion. A stable key lets a list item reappear or move while another item finishes leaving.

## How it works

The build plugin detects marked native elements at supported JSX render sites. It follows stylesheet imports and transitive `@apply` aliases and inserts a presence boundary at the expression. Narrow the initial CSS scan with `neuiLeaving({ styles: ['src/app.css'] })`; these globs are relative to the Vite root.

At runtime, exiting hosts receive `data-leaving="true"`, `inert` and `aria-hidden`. The runtime waits for every CSS transition on the host itself, including delayed transitions, and handles cancellation. When `getAnimations()` is unavailable it estimates the end using computed transition durations and delays. On the server it renders the original markup. Keep state needed after a completed removal in the parent.

## Supported shapes and limits

| Works | Outside the automatic transform |
| --- | --- |
| A marked HTML host on the right of `&&`, or a ternary with marked hosts or `null` / `false` | A conditional around a custom component, a fragment or an unmarked wrapper |
| A direct `.map()` returning a marked native element with a stable key | Unkeyed lists, arbitrary function calls, JSX passed in props |
| A static class token or a literal inside an expression, and global CSS aliases | Runtime-generated class names, CSS Modules and markers only on descendants |
| A conditional inside a mounted parent or in the return of a named component | Removal of the entire containing component or a route above the boundary |
| CSS transitions on the retained host | Waiting for child transitions or CSS keyframe animations |

Use a nonzero transition duration for visible motion. With no active root transitions, browsers with `getAnimations()` remove the node immediately. For custom transitions include `motion-reduce:transition-none`. If focus needs to move to a particular control after dismissal, the application should move it there.

## Entry points

| Import | Purpose |
| --- | --- |
| `@neui-tools/leaving` or `@neui-tools/leaving/vite` | Named or default export of the Vite plugin |
| `@neui-tools/leaving/tailwind.css` | Tailwind variant and disclosure presets |
| `@neui-tools/leaving/presence` | React runtime imported by transformed modules |

Licensed under ISC.

## Compose the Vite transforms

`neuiLeaving()` handles `&&`, ternaries and keyed `.map()` calls in one pass. If your project has its own visibility shorthand, put its Vite plugin before `neuiLeaving()`. Give the shorthand plugin `enforce: 'pre'` so both run in the same Vite phase, before JSX compilation.

For finer control, import individual plugins from `@neui-tools/leaving/vite/transformers`. Include only the patterns you need. Each accepts the same `styles` option as the preset.

```ts
import { defineConfig } from 'vite'
import { keyedMap, logicalAnd, ternary } from '@neui-tools/leaving/vite/transformers'
import { tableVisibility } from './build/table-visibility' // your project's pre-plugin

export default defineConfig({
  plugins: [logicalAnd(), tableVisibility(), ternary(), keyedMap()],
})
```

For example, a table plugin could rewrite a row's visibility prop into
`visible ? <tr className="leaving:opacity-0">…</tr> : null`.
The following `ternary()` pass can then wrap that expression at a supported JSX render site.
If the table plugin also emits `&&`, move `logicalAnd()` after it.

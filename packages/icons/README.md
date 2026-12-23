# SVG masks with motion presets

```sh
npx @neui-tools/cli add icons
```

Run in the Vite application directory with Tailwind CSS v4 configured. The installer adds the dependency, registers the plugin, seeds `neui-icons.generated.css` beside package.json and imports it from the Tailwind entry. Follow the printed steps for ambiguous or shared configs. The starter includes menu, close and a default crossfade.

```html
<button class="group" aria-label="Toggle menu">
  <span aria-hidden class="block size-6 text-teal-700 icon-menu icon-to-close icon-transition duration-300 ease-in-out group-hover:icon-progress-100"></span>
</button>
```

## Configure the design system

Keep the existing Tailwind plugin. Replace the starter call in the Vite plugins array. The installer already imports `neuiIcons`. Import `defineIcons`, `definePreset`, `defineTransition` and `crossfade` from the root entry. Install the optional effects separately:

```sh
npx @neui-tools/cli add icon-transition-dissolve icon-transition-shift
```

```ts
import { dissolve } from '@neui-tools/icon-transition-dissolve'
import { shift } from '@neui-tools/icon-transition-shift'

const icons = defineIcons({
  menu: { path: 'M4 6H20M4 12H20M4 18H20', strokeWidth: 2 },
  close: { path: 'M5 5L19 19M19 5L5 19', strokeWidth: 2 },
  play: 'M6 4L20 12L6 20Z',
  pause: 'M5 4H10V20H5ZM14 4H19V20H14Z',
})

const spin = defineTransition(({ctx, from, to, progress: p}) => {
  ctx.translate(12, 12)
  ctx.rotate(Math.PI * 2 * p)
  ctx.translate(-12, -12)
  ctx.globalAlpha = 1 - p
  from()
  ctx.globalAlpha = p
  to()
})

const navigation = definePreset({
  fallback: dissolve,
  pairs: [{ from: 'menu', to: 'close', draw: spin }]
})

neuiIcons({ icons, presets: {
  default: { fallback: crossfade }, navigation, quiet: { fallback: shift }
}})
```

Export presets from design modules. TypeScript checks their pair keys when the application registers them. Exact directions take precedence over automatic inversion (original endpoints, 1 − progress). Add an explicit reverse pair or set reversible to false on the forward pair. Other pairs use the required preset fallback. Duplicate directions fail the build.

Supply SVG path data, with origin (0,0), a square size (default 24), optional strokeWidth (round caps and joins), or fillRule (default nonzero). Strings are filled 24-unit paths. Use lowercase kebab-case keys. Reserve transition, transition-, preset-, progress- and to- for utilities and none for disabling motion.

Draw callbacks must be synchronous and self-contained. Their source is compiled into both renderers. Use a function declaration or arrow with standard JS globals and a portable subset of Canvas operations, with helpers inside the function. Captured values, bound functions, DOM and external imports are unavailable. Draw on a 24 × 24 alpha mask. Each endpoint callback traces its shape in the current transform.

## Inherit motion

```html
<nav class="group icon-preset-navigation">
  <span class="inline-block size-6 icon-menu icon-to-close icon-transition group-hover:icon-progress-100"></span>
  <span class="inline-block size-6 icon-play icon-to-pause icon-transition-quiet group-hover:icon-progress-100"></span>
</nav>
```

The first icon inherits the parent's policy. The second overrides it. Use icon-progress-0 and icon-progress-100 for static endpoints, icon-transition for the inherited preset or default, and icon-transition-none for immediate changes. Tailwind variants work on real elements and their before/after boxes. Reduced motion skips the transition.

## Build and compatibility

Vite refreshes the physical CSS on startup and build. Keep it visible to Tailwind CSS IntelliSense. For multiple CSS roots, configure the editor entry explicitly. Set cssFile relative to Vite root and adjust the CSS import together for custom layouts. Each icon and each preset adds two named utilities. Register only the geometry you use.

Serve the emitted neui-icons directory alongside the application. Revalidate stable asset names on deploy. Allow same-origin modules and data images. Native Paint Worklet takes precedence. Without it a lazy Canvas module encodes active masks as PNG at device pixel ratio on the main thread. The SVG endpoints still switch before modules load or when scripts fail. Prefer small numbers of simultaneous transitions. Direct progress scrubbing, scroll timelines and inherited progress are outside the PNG adapter's contract.

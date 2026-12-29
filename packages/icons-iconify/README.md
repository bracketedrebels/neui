# Local collections and custom SVG

Run these commands in the Vite application directory with Node.js 24+, npm and Tailwind CSS v4. The CLI sets up Icons and adds the adapter. Install only the collections you need and register them in Vite.

```sh
npx neuicli add icons icons-iconify
npm install -D @iconify-json/heroicons @iconify-json/lucide
```

Pass the registry to the existing Vite plugin.

```ts
import { icons as heroicons } from '@iconify-json/heroicons'
import { icons as lucide } from '@iconify-json/lucide'
import { iconify } from '@neui-tools/icons-iconify'
import { svg } from '@neui-tools/icons/svg'
import { neuiIcons } from '@neui-tools/icons/vite'

const icons = {
  ...iconify(heroicons),
  ...iconify(lucide, { prefix: 'line', names: ['pause', 'play'] }),
  logo: svg('./src/logo.svg'),
}
const plugin = neuiIcons({ icons })
```

Use `icon-heroicons-play-solid icon-to-line-pause icon-transition` and toggle `icon-progress-100`. The same presets and reversible pairs work across collections. Prefixes default to the collection ID. Use distinct prefixes to avoid overwriting keys. Omit `names` for the whole collection including aliases. Narrow the list to reduce build time or exclude unsupported SVGs.

Files resolve from Vite root. Inline markup also works with `svg('<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>')`. Monochrome masks support paths, basic shapes and transformed groups. Color and opacity detail is lost. Flatten styles, gradients, filters, clipping and external references before importing. Check each collection's license, including [Heroicons](https://github.com/tailwindlabs/heroicons/blob/master/LICENSE) and [Lucide](https://lucide.dev/license).

Vite generates the full utility sheet for Tailwind IntelliSense and development. Production reads literal source, target and preset declarations across emitted CSS chunks. Both renderers keep the referenced geometry, the default preset and eligible pairs. No collection API calls run in the browser. For dynamic classes, list complete candidates with `@source inline("icon-logo icon-to-line-play");`. Use `treeShake: false` when CSS is built separately. This preserves the JS registry only, so the stylesheet must still contain the utilities.

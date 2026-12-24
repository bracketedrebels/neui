import { readFile, writeFile } from 'node:fs/promises'
import { compile } from 'tailwindcss'
import { resolveConfig } from 'vite'
import { neuiIcons } from '@neui-tools/icons/vite'
import { crossfade } from '@neui-tools/icons'
import { fieldIcons, fieldMotion } from './dist/vite.js'

// Ship the same masks for plain CSS consumers and Tailwind builds.
const cssFile = 'dist/icons.css'
const plugin = neuiIcons({ icons: fieldIcons, presets: { default: { fallback: crossfade }, fields: fieldMotion }, cssFile })
await resolveConfig({ configFile: false, plugins: [plugin] }, 'build')
const source = await readFile(cssFile, 'utf8')
const sheet = await compile('@tailwind utilities;\n' + source)
const classes = Object.keys(fieldIcons).flatMap(name => ['icon-' + name, 'icon-to-' + name])
await writeFile('dist/masks.css', sheet.build([...classes, 'icon-transition-fields', 'icon-progress-100']))

// Resolve @apply here so both CSS entry points work without a consumer-side transform.
const ridge = await compile(await readFile('src/ridge.css', 'utf8'))
await writeFile('dist/ridge.css', ridge.build([]))

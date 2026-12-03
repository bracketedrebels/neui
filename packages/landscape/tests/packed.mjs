import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, writeFile, rm, symlink, readdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const root = await mkdtemp(join(tmpdir(), 'landscape-consumer-'))
const deps = resolve('node_modules'), dest = join(root, 'node_modules/@neui-tools/landscape')
try {
  await mkdir(dest, { recursive: true })
  execFileSync('tar', ['-xzf', resolve(process.argv[2]), '--strip-components=1', '-C', dest])
  for (const name of ['vite', 'react', 'tailwindcss', '@tailwindcss', '@types'])
    await symlink(join(deps, name), join(root, 'node_modules', name))
  await writeFile(join(root, 'package.json'), '{"type":"module","private":true}')
  await writeFile(join(root, 'vite.config.mjs'), "import { neuiLandscape } from '@neui-tools/landscape/vite'; import tailwind from '@tailwindcss/vite'; export default { plugins: [neuiLandscape({canvasSelector:'#consumer-light'}),tailwind()] }")
  const markers = ['cast-shadow', 'receive-light']
  const properties = [...(await readFile(join(dest, 'styles.css'), 'utf8')).matchAll(/@property --neui-([\w-]+)/g)]
    .map(match => match[1]).filter(name => !markers.includes(name)).concat('landscape-z')
  const classes = ['neui-landscape', 'neui-contour', 'neui-support-backed', '-neui-elevation-8', 'neui-bevel-[1.5px]',
    'neui-light-at-20', 'neui-light-length-2-75', 'neui-light-color-amber-300', 'neui-glyph-[chevron]',
    ...markers.flatMap(name => ['neui-' + name, 'hover:neui-' + name, 'neui-' + name + '-on', 'neui-' + name + '-off']),
    ...properties.map(name => 'neui-' + name + '-(--fixture-' + name + ')')]
  await writeFile(join(root, 'index.html'), '<link rel="stylesheet" href="./style.css"><div class="' + classes.join(' ') + '"></div>')
  await writeFile(join(root, 'style.css'), '@import "tailwindcss";\n@import "@neui-tools/landscape/tailwind.css";')
  await writeFile(join(root, 'types.mts'), "import {mountLandscape} from '@neui-tools/landscape'; import {useLandscapeRef} from '@neui-tools/landscape/react'; import {neuiLandscape} from '@neui-tools/landscape/vite'; mountLandscape(document).dispose(); neuiLandscape({tension:.5,canvasSelector:'#consumer-light'}); useLandscapeRef<HTMLDivElement>();")
  execFileSync(process.execPath, [join(deps, 'typescript/bin/tsc'), '--noEmit','--strict','--skipLibCheck','--target','ES2022','--module','NodeNext','types.mts'], { cwd: root, stdio: 'inherit' })
  execFileSync(process.execPath, [join(deps,'vite/bin/vite.js'), 'build'], { cwd: root, stdio: 'inherit' })
  const assets = join(root,'dist/assets'), names = await readdir(assets)
  assert(names.some(n => n.startsWith('preview-worker-')))
  const css = await readFile(join(assets, names.find(n => n.endsWith('.css'))),'utf8')
  const compact = css.replace(/:\s+/g, ':')
  for (const name of markers) {
    assert(compact.includes('.neui-' + name + '{--neui-' + name + ':on}'), name)
    assert(compact.includes('.hover\\:neui-' + name), 'hover:' + name)
    assert(!compact.includes('.neui-' + name + '-on') && !compact.includes('.neui-' + name + '-off'), name)
  }
  for (const name of properties) assert(compact.includes('--neui-' + name + ':var(--fixture-' + name + ')'), name)
  for (const declaration of ['--neui-support:backed', '--neui-elevation:-8px', '--neui-bevel:1.5px',
    '--neui-light-at:20%', '--neui-light-length-2:75%', '--neui-light-color:var(--color-amber-300)', '--neui-glyph:chevron'])
    assert(compact.includes(declaration), declaration)
  assert(css.includes('@property --neui-light-at-2') && css.includes('.neui-contour'))
} finally {
  await rm(root,{ recursive:true, force:true })
}

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, writeFile, rm, symlink, readdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

const root = await mkdtemp(join(tmpdir(), 'focus-tracker-consumer-'))
const deps = resolve('node_modules')
const dest = join(root, 'node_modules/@neui-tools/focus-tracker')
try {
  await mkdir(dest, { recursive: true })
  execFileSync('tar', ['-xzf', resolve(process.argv[2]), '--strip-components=1', '-C', dest])
  await symlink(join(deps, 'vite'), join(root, 'node_modules/vite'))
  await writeFile(join(root, 'package.json'), '{"type":"module","private":true}')
  await writeFile(join(root, 'vite.config.mjs'), "import { neuiFocusTracker } from '@neui-tools/focus-tracker/vite'; export default { plugins: [neuiFocusTracker({prefix:'--geometry'})] }")
  await writeFile(join(root, 'index.html'), '<form class="neui-focus-tracker"><input class="neui-focus-trackable"></form>')
  await writeFile(join(root, 'consumer.mts'), "import {mountFocusTracker} from '@neui-tools/focus-tracker'; import {neuiFocusTracker} from '@neui-tools/focus-tracker/vite'; mountFocusTracker(document, {prefix:'--geometry'}).dispose(); neuiFocusTracker({trackableClass:'field',trackerClass:'form'});")
  const run = (binary, ...args) => execFileSync(process.execPath, [join(deps, binary), ...args], { cwd: root, stdio: 'inherit' })
  run('typescript/bin/tsc','--strict','--noEmit','--skipLibCheck','--target','ES2022','--module','NodeNext','consumer.mts')
  run('vite/bin/vite.js', 'build')
  const assets = join(root, 'dist/assets')
  const js = await readFile(join(assets, (await readdir(assets)).find(name => name.endsWith('.js'))), 'utf8')
  assert(js.includes('--geometry') && js.includes('registerProperty'))
} finally {
  await rm(root, { recursive: true, force: true })
}

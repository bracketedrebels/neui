import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, writeFile, rm, symlink, readdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const root = await mkdtemp(join(tmpdir(), 'landscape-consumer-'))
const deps = resolve('node_modules'),
  dest = join(root, 'node_modules/@neui-tools/landscape')
const write = (name, body) => writeFile(join(root, name), body)
try {
  await mkdir(dest, { recursive: true })
  execFileSync('tar', ['-xzf', resolve(process.argv[2]), '--strip-components=1', '-C', dest])
  for (const name of ['vite', 'tailwindcss', '@tailwindcss', 'postcss', 'harfbuzzjs'])
    await symlink(join(deps, name), join(root, 'node_modules', name))
  await write('package.json', '{"type":"module","private":true}')
  await write(
    'vite.config.mjs',
    "import {neuiLandscape} from '@neui-tools/landscape/vite';import tw from '@tailwindcss/vite';export default {plugins:[neuiLandscape({entry:'style.css'}),tw()]}",
  )
  await write(
    'index.html',
    '<link rel="stylesheet" href="./style.css"><div class="tw:ls tw:ls-end-scope-path tw:ls-end-scope-stroke tw:ls-elevation-vm4">Example</div>',
  )
  await write(
    'types.mts',
    "import {mountLandscape} from '@neui-tools/landscape';import {neuiLandscape} from '@neui-tools/landscape/vite';neuiLandscape({auto:false});mountLandscape(document.body,{onFrame:f=>console.log(f.renderer)}).dispose()",
  )
  execFileSync(
    join(deps, '.bin/tsc'),
    ['--noEmit', '--strict', '--skipLibCheck', '--module', 'NodeNext', '--target', 'ES2022', 'types.mts'],
    { cwd: root },
  )
  for (const locked of [false, true]) {
    await write(
      'style.css',
      '@import "tailwindcss" prefix(tw);\n@plugin "@neui-tools/landscape/tailwind" {elevation:-4,0,3;' +
        (locked ? 'end-scope:stroke;' : '') +
        '}',
    )
    execFileSync(join(deps, '.bin/vite'), ['build', '--logLevel', 'error'], { cwd: root, stdio: 'inherit' })
    const assets = join(root, 'dist/assets')
    const files = await readdir(assets)
    assert.ok(files.some((f) => f.endsWith('.wasm')))
    assert.ok(files.some((f) => f.endsWith('.ttf')))
    const css = await readFile(
      join(
        assets,
        files.find((f) => f.endsWith('.css')),
      ),
      'utf8',
    )
    assert.match(css, /--ls-elevation:\s*vm4/)
    assert.equal(css.includes('--ls-end-scope:'), !locked)
  }
} finally {
  await rm(root, { recursive: true, force: true })
}

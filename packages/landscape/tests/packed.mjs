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
  for (const name of ['vite', 'tailwindcss', '@tailwindcss', 'postcss', 'harfbuzzjs', 'rxjs', 'svgpath'])
    await symlink(join(deps, name), join(root, 'node_modules', name))
  await write('package.json', '{"type":"module","private":true}')
  await write('accent.css', `
    @property --accent-depth { syntax: "<length>"; inherits: false; initial-value: 0px }
    @utility accent { --accent-depth: 13px }
  `)
  await write('accent.ts', `
    import { map } from 'rxjs'
    import type { PluginFactory } from '@neui-tools/landscape'
    const factory: PluginFactory = ({marker}) => ({
      beforeGeometry: map(frame => ({
        ...frame,
        shapes: frame.shapes.map(shape => {
          if (shape.kind !== 'rectangle' || !shape.markers.includes(marker)) return shape
          const top = parseFloat(shape.properties['--accent-depth'])
          return { ...shape, bounds: { ...shape.bounds, top } }
        })
      }))
    })
    export default factory
  `)
  await write(
    'vite.config.mjs',
    "import {definePlugin,gap,stickyGeometry,neuiLandscape} from '@neui-tools/landscape/vite';import tw from '@tailwindcss/vite';export default {plugins:[neuiLandscape({plugins:[gap(),stickyGeometry(),definePlugin({name:'accent',css:new URL('./accent.css',import.meta.url),runtime:new URL('./accent.ts',import.meta.url)})],stylesheet:'generated.css',entry:'style.css'}),tw()]}",
  )
  await write(
    'index.html',
    '<link rel="stylesheet" href="./style.css"><div class="tw:ls tw:accent tw:ls-sticky tw:ls-sticky-top-[12px] tw:ls-sticky-block-[16px] tw:ls-sticky-inline-end-auto tw:ls-sticky-strength-[1.5] tw:ls-attachment-viewport tw:ls-lamp-1-attachment-block-[0.5] tw:ls-gap tw:ls-gap-mode-cut tw:ls-gap-at-[15%] tw:ls-gap-len-[20%] tw:ls-end-scope-path tw:ls-end-scope-stroke tw:ls-elevation-vm4 tw:ls-lamp-1-span-full tw:ls-lamp-2-span-[25%_50%] tw:ls-lamp-1-r-[118px] tw:ls-lamp-2-offset-(--shift)">Example</div>',
  )
  await write(
    'types.mts',
    "import {mountLandscape} from '@neui-tools/landscape';import {gap,stickyGeometry,neuiLandscape} from '@neui-tools/landscape/vite';neuiLandscape({auto:false,plugins:[gap(),stickyGeometry()],stylesheet:'generated.css'});mountLandscape(document.body,{scrollTimeline:true,onFrame:f=>console.log(f.renderer)}).dispose()",
  )
  execFileSync(
    join(deps, '.bin/tsc'),
    ['--noEmit', '--strict', '--skipLibCheck', '--module', 'NodeNext', '--target', 'ES2022', 'types.mts', 'accent.ts'],
    { cwd: root },
  )
  for (const locked of [false, true]) {
    await write(
      'style.css',
      '@import "tailwindcss" prefix(tw);@import "./generated.css";\n@plugin "@neui-tools/landscape/tailwind" {elevation:-4,0,3;' +
        (locked ? 'end-scope:stroke;lamp-1-at:0%;lamp-2-len:25%,50%;' : '') +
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
    assert.match(css, /--accent-depth:\s*13px/)
    assert.match(await readFile(join(root,'generated.css'),'utf8'), /@utility accent/)
    assert.match(css, /--ls-gap-mode:\s*cut/)
    assert.match(css, /--ls-sticky-top:\s*12px/)
    assert.match(css, /--ls-sticky-block-start:\s*16px/)
    assert.match(css, /--ls-sticky-block-end:\s*16px/)
    assert.match(css, /--ls-sticky-inline-end:\s*auto/)
    assert.match(css, /--ls-sticky-strength:\s*1\.5/)
    assert.match(css, /--ls-attachment:\s*1/)
    assert.match(css, /--ls-lamp-1-attachment-block:\s*0?\.5/)
    assert.match(css, /--ls-gap-at:\s*15%/)
    assert.match(css, /--ls-gap-len:\s*20%/)
    const scripts = await Promise.all(files.filter(f => f.endsWith('.js')).map(f => readFile(join(assets, f), 'utf8')))
    const html = await readFile(join(root, 'dist/index.html'), 'utf8')
    const names = files.filter(f => f.endsWith('.js'))
    const chunks = ['@compute', '#version 300 es', 'createRadialGradient'].map(marker => {
      const index = scripts.findIndex(script => script.includes(marker))
      assert.ok(index >= 0, 'Missing backend ' + marker)
      assert.ok(!html.includes(names[index]), 'Unexpected eager load of ' + names[index])
      return names[index]
    })
    assert.equal(new Set(chunks).size, 3)
    assert.ok(scripts.some(s => s.includes('tw:ls-gap')))
    assert.ok(scripts.some(s => s.includes('tw:accent')))
    assert.match(css, /--ls-elevation:\s*vm4/)
    assert.match(css, /--ls-lamp-1-r:\s*118px/)
    assert.match(css, /--ls-lamp-2-offset:\s*var\(--shift\)/)
    for (const [key, value] of [['1-at', '0%'], ['1-len', '100%'], ['2-at', '25%'], ['2-len', '50%']]) {
      assert.equal(css.replaceAll(' ', '').includes('--ls-lamp-' + key + ':' + value), !locked)
    }
    assert.equal(css.includes('--ls-end-scope:'), !locked)
  }
} finally {
  await rm(root, { recursive: true, force: true })
}

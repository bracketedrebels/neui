import { testVersions } from './versions.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const archive = resolve(process.argv[2])
const root = mkdtempSync(join(tmpdir(), 'neui-cli-consumer-'))
const app = join(root, 'apps/web')
const lock = JSON.parse(readFileSync(new URL('../../../package-lock.json', import.meta.url))).packages
const write = (path, text) => writeFileSync(join(root, path), text)
const json = path => JSON.parse(readFileSync(join(root, path)))
const run = (cwd, bin, ...args) => execFileSync(bin, args, { cwd, encoding: 'utf8' })
const names = Object.keys(lock)
  .filter(path => /^packages\/[^/]+$/.test(path) && path !== 'packages/cli' && !lock[path].private)
  .map(path => path.slice('packages/'.length))
try {
  mkdirSync(join(app, 'src'), { recursive: true })
  mkdirSync(join(root, 'apps/other'))
  // Local workspace copies of the release archives allow testing before publication.
  for (const name of names) {
    const dir = join(root, 'packages', name)
    mkdirSync(dir, { recursive: true })
    const [{ filename }] = JSON.parse(run(new URL('../../../', import.meta.url), 'npm', 'pack',
      '--workspace', '@neui-tools/' + name, '--json', '--silent', '--pack-destination', root))
    run(dir, 'tar', '-xf', join(root, filename), '--strip-components=1')
    const path = 'packages/' + name + '/package.json'
    const packed = json(path)
    assert.equal(packed.neui?.install?.version, 1, name)
    // npm runs prepare on linked workspaces, unlike registry tarballs which already contain the build.
    if (packed.scripts?.prepare) {
      delete packed.scripts.prepare
      write(path, JSON.stringify(packed))
    }
    rmSync(join(root, filename))
  }
  write('package.json', JSON.stringify({ private: true, workspaces: ['apps/*', 'packages/*'], devDependencies: { 'neuicli': 'file:' + archive } }))
  write('apps/other/package.json', '{"name":"other","private":true}')
  const deps = Object.fromEntries(['vite', 'typescript', 'tailwindcss', '@tailwindcss/vite', 'react', 'react-dom'].map(n => [n, lock['node_modules/' + n].version]))
  deps.typescript = lock['packages/json-schema-import'].devDependencies.typescript
  write('apps/web/package.json', JSON.stringify({ name: 'web', private: true, type: 'module', devDependencies: deps }))
  write('apps/web/tsconfig.json', '{"files":[],"references":[{"path":"./tsconfig.app.json"}]}')
  write('apps/web/tsconfig.app.json', '{"compilerOptions":{"module":"ESNext","moduleResolution":"Bundler","types":["vite/client"],"skipLibCheck":true},"include":["src"]}')
  write('apps/web/vite.config.ts', "import {defineConfig} from 'vite'\nimport tw from '@tailwindcss/vite'\nexport default defineConfig({plugins:[tw(),]})")
  write('apps/web/src/app.css', '@import "tailwindcss";\n')
  write('apps/web/src/status.schema.yml', 'oneOf: [{const: draft}, {const: published}]')
  write('apps/web/src/main.ts', `import './app.css'
import status from './status.schema.yml'
const choices: readonly ['draft', 'published'] = status.enum
document.title = tr\`Hello CLI\` + choices[0]`)
  write('apps/web/index.html', '<span class="hover:icon-to-menu"></span><script type="module" src="/src/main.ts"></script>')
  write('.gitignore', 'node_modules/\ndist/\n')
  run(root, 'npm', 'install', '--no-audit', '--no-fund')
  run(root, 'git', 'init', '-q')
  run(root, 'git', 'add', '.')
  const add = (...selection) => run(app, 'npx', '--offline', 'neuicli', 'add', ...selection)
  const cli = join(root, 'node_modules/neuicli/cli.js')
  const runtime = join(root, 'runtime.cjs')
  const launch = (...args) => spawnSync(process.execPath, ['--require', runtime, cli, ...args], { cwd: root, encoding: 'utf8' })
  write('runtime.cjs', `Object.defineProperty(process.versions, 'node', { value: '14.17.6' })
delete globalThis.fetch`)
  for (const args of [['list'], ['readme', 'morph'], ['add', 'morph']]) {
    const result = launch(...args)
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.match(result.stderr, /requires Node\.js 24 or later\. Found v14\.17\.6.*nvm use 24/)
    assert.doesNotMatch(result.stderr, /ReferenceError|fetch is not defined/)
  }
  write('runtime.cjs', 'delete globalThis.fetch')
  assert.match(launch('list').stderr, /Registry commands require fetch/)
  assert.match(run(root, process.execPath, cli, '--help'), /readme/)
  add('morph', 'morph-branching', 'json-schema')
  assert.equal(run(root, 'git', 'diff', '--name-only', '--', 'apps/web', ':!apps/web/package.json'), '')
  add(...names)
  assert.match(readFileSync(join(app, 'src/app.css'), 'utf8'), /@import "\.\.\/neui-icons.generated.css"/)
  assert.ok(readFileSync(join(app, 'neui-icons.generated.css'), 'utf8').includes('@utility icon-menu '))
  const manifest = json('apps/web/package.json')
  for (const name of names) {
    const pkg = json('packages/' + name + '/package.json')
    assert.ok(manifest[pkg.neui.install.dependency][pkg.name])
  }
  const tsconfig = readFileSync(join(app, 'tsconfig.app.json'), 'utf8')
  assert.deepEqual(JSON.parse(tsconfig).contentMappers, [{ package: '@neui-tools/json-schema-import' }])
  assert.match(readFileSync(join(app, 'vite.config.ts'), 'utf8'), /schemaImports\(\)/)
  add('json-schema-import')
  assert.equal(readFileSync(join(app, 'tsconfig.app.json'), 'utf8'), tsconfig)
  assert.deepEqual(json('package-lock.json').packages['apps/web'].dependencies, manifest.dependencies)
  assert.deepEqual(Object.keys(json('package.json').devDependencies), ['neuicli'])
  assert.deepEqual(json('apps/other/package.json'), { name: 'other', private: true })
  run(app, 'npm', 'exec', '--offline', '--', 'tsc', '-p', 'tsconfig.app.json', '--noEmit', '--runExternalCode')
  run(app, 'npm', 'exec', '--offline', '--', 'vite', 'build')
  assert.ok(readFileSync(join(app, 'dist/index.html'), 'utf8').includes('neui-icons/loader.js'))
  assert.deepEqual(readdirSync(join(app, 'dist/neui-icons')).sort(), ['fallback.js', 'loader.js', 'paint.js'])
  for (const file of ['paint.js', 'fallback.js']) {
    const code = readFileSync(join(app, 'dist/neui-icons', file), 'utf8')
    assert.match(code, /menu:/)
    assert.doesNotMatch(code, /close:/)
  }
  write('apps/web/probe.mjs', `
    import { dissolve } from '@neui-tools/icon-transition-dissolve'
    import { shift } from '@neui-tools/icon-transition-shift'
    import { definePreset } from '@neui-tools/icons'
    import { iconify } from '@neui-tools/icons-iconify'
    if (!iconify({ prefix: 'demo', icons: { dot: { body: '<circle r="4"/>' } } })['demo-dot'].svg) throw Error('Missing icon')
    for (const fallback of [dissolve, shift]) {
      if (typeof definePreset({fallback}).fallback !== 'function') throw Error('Missing draw callback')
    }
  `)
  run(app, process.execPath, 'probe.mjs')
  const assets = join(app, 'dist/assets')
  const js = readdirSync(assets).filter(f => f.endsWith('.js')).map(f => readFileSync(join(assets, f), 'utf8')).join('')
  assert.ok(js.includes('Hello CLI') && !js.includes('tr`'))
  assert.ok(js.includes('draft'))
  for (const name of ['leaving', 'landscape']) assert.ok(readFileSync(join(app, 'src/app.css'), 'utf8').includes('@neui-tools/' + name + '/tailwind.css'))
  run(root, 'git', 'add', '-N', '.')
  const diff = () => run(root, 'git', 'diff', '--binary')
  const first = diff()
  assert.ok(first.includes('package-lock.json'))
  add(...names.toReversed(), 'i18n')
  assert.equal(diff(), first)
  const shared = "export default {plugins: []}\n"
  write('vite.config.mjs', shared)
  write('apps/web/package.json', JSON.stringify({ ...manifest, scripts: { build: 'vite build --config ../../vite.config.mjs' } }))
  const sharedRun = spawnSync('npx', ['--offline', 'neuicli', 'add', 'i18n'], { cwd: app, encoding: 'utf8' })
  assert.equal(sharedRun.status, 0, sharedRun.stderr)
  assert.match(sharedRun.stderr, /import neuiI18n from '@neui-tools\/i18n\/vite'/)
  assert.match(sharedRun.stderr, /plugins array: neuiI18n\(\)/)
  assert.equal(readFileSync(join(root, 'vite.config.mjs'), 'utf8'), shared)
  await testVersions(cli)
  console.log('Packed CLI configured all selected packages, built the workspace and preserved the complete diff on repeat.')
} finally { rmSync(root, { recursive: true, force: true }) }

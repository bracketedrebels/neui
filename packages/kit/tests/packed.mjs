import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const archive = resolve(process.argv[2])
const deps = resolve('node_modules')
const root = mkdtempSync(join(tmpdir(), 'field-consumer-'))
const read = file => readFileSync(join(root, file), 'utf8')
const write = (file, content) => writeFileSync(join(root, file), content)
const run = (binary, ...args) => execFileSync(binary, args, { cwd: root, stdio: 'inherit' })

try {
  const { name, version, dependencies, peerDependencies, neui } = JSON.parse(
    execFileSync('tar', ['-xOf', archive, 'package/package.json'], { encoding: 'utf8' }),
  )
  const target = join(root, 'node_modules', name)
  mkdirSync(target, { recursive: true })
  run('tar', '-xf', archive, '--strip-components=1', '-C', target)

  // Resolve only the declared dependencies and the consumer's toolchain. This also
  // lets us use unpublished workspace versions without consulting the registry.
  const modules = new Set([
    ...Object.keys(dependencies), ...Object.keys(peerDependencies),
    '@tailwindcss/vite', '@types/react', 'react-dom',
  ])
  for (const id of modules) {
    const link = join(root, 'node_modules', id)
    mkdirSync(dirname(link), { recursive: true })
    symlinkSync(join(deps, id), link, 'dir')
  }

  write('package.json', JSON.stringify({ private: true, type: 'module', dependencies: { [name]: version } }))
  write('vite.config.mjs', "import tailwind from '@tailwindcss/vite'\nexport default { plugins: [tailwind()] }\n")
  write('style.css', '@import "tailwindcss";\n')
  write('index.html', '<link rel="stylesheet" href="./style.css"><main class="neui-surface text-ink"></main>')

  const configure = () => run(process.execPath, join(deps, '.bin/neui'), 'add', name.split('/').at(-1))
  const config = () => ['package.json', 'vite.config.mjs', 'style.css'].map(read)
  configure()
  const first = config()
  assert.ok(first[1].includes(neui.install.vite.from) && first[1].includes('neuiKit()'))
  assert.ok(first[2].includes(neui.install.tailwind.import))
  configure()
  assert.deepEqual(config(), first, 'Repeated CLI setup must leave all three files unchanged')

  write('types.tsx', `
    import { useChoice, useVirtualWindow, calendarDraft } from '${name}'
    import type { Option } from '${name}'
    import { mountKit } from '${name}/dom'
    import { neuiKit } from '${name}/vite'
    const options = [['a', 'Alpha']] as const satisfies readonly Option[]
    const picker = useChoice({ options, selected: ['a'], onChange: values => { const selected: 'a'[] = values } })
    // @ts-expect-error Selection is constrained to catalogue keys.
    useChoice({ options, selected: ['b'], onChange() {} })
    const date = calendarDraft('2028-02-29')
    const list = useVirtualWindow<HTMLUListElement, HTMLLIElement>({ count: 10 })
    const dispose: () => void = mountKit(document)
    neuiKit({ auto: false, icons: false })
  `)
  run(join(deps, '.bin/tsc'), '--noEmit', '--strict', '--skipLibCheck', '--module', 'NodeNext',
    '--target', 'ES2022', '--jsx', 'react-jsx', 'types.tsx')

  write('server.mjs', `
    import assert from 'node:assert/strict'
    import { createElement } from 'react'
    import { renderToStaticMarkup } from 'react-dom/server'
    import { useChoice } from '${name}'
    import { mountKit } from '${name}/dom'
    assert.equal(typeof mountKit, 'function')
    function Example() {
      const { open } = useChoice({ options: [], selected: [], onChange() {} })
      return createElement('section', { className: 'neui-ridge' }, createElement('header', null, open ? 'Open' : 'Projects'))
    }
    assert.equal(renderToStaticMarkup(createElement(Example)), '<section class="neui-ridge"><header>Projects</header></section>')
  `)
  run(process.execPath, 'server.mjs')

  run(join(deps, '.bin/vite'), 'build', '--logLevel', 'error')
  const files = readdirSync(join(root, 'dist/assets'))
  const assets = extension => files.filter(file => file.endsWith(extension)).map(file => read('dist/assets/' + file)).join('')
  const css = assets('.css')
  const ridge = readFileSync(join(target, 'dist/ridge.css'), 'utf8')
  assert.doesNotMatch(ridge, /@apply/)
  assert.match(ridge, /\.neui-ridge\s*\{[^}]*display: flex/)
  assert.match(ridge, /flex-direction: column/)
  for (const rule of ['.neui-ridge', '.neui-choice', '.neui-swipe-right', '.neui-calendar-grid',
    '.icon-kit-calendar', '.icon-transition-fields', '.text-ink']) assert.ok(css.includes(rule), 'Missing ' + rule)
  assert.ok(assets('.js').includes('--ls-gap-len'), 'The HTML entry must load the contour bindings')
  assert.ok(files.some(file => file.endsWith('.wasm')), 'Missing Landscape renderer asset')
  assert.match(read('dist/index.html'), /neui-icons\/loader\.js/)
  for (const file of ['paint.js', 'fallback.js']) assert.match(read('dist/neui-icons/' + file), /kit-chevron-up/)
} finally {
  rmSync(root, { recursive: true, force: true })
}

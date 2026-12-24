import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Check installation, public types and server rendering on both supported React majors. */
export function checkForms(folder, archives) {
  for (const major of [18, 19]) {
    const consumer = join(folder, 'react-' + major)
    mkdirSync(consumer)
    checkConsumer(consumer, archives, major)
  }
}

function checkConsumer(folder, archives, major) {
  const version = String(major)
  const dependencies = {
    react: version,
    'react-dom': version,
    '@types/react': version,
    '@types/react-dom': version,
    typescript: '7.1.2',
  }
  for (const [name, path] of archives) dependencies['@neui-tools/' + name] = 'file:' + path
  const write = (name, data) => writeFileSync(join(folder, name), data)
  const run = (bin, ...args) => execFileSync(bin, args, { cwd: folder, stdio: 'inherit' })
  write('package.json', JSON.stringify({ private: true, type: 'module', dependencies }))
  run('npm', 'install', '--strict-peer-deps', '--ignore-scripts', '--no-fund', '--no-audit')
  write('consumer.mts', `
    import { createElement } from 'react'
    import { renderToStaticMarkup } from 'react-dom/server'
    import morph, { module as field, pathEq } from '@neui-tools/morph'
    import { branching, drafts } from '@neui-tools/morph-branching'
    import { traversal } from '@neui-tools/json-schema'

    const { configure, predicate, validate } = morph()({ oneOf: [{ type: 'number' }, { type: 'string' }] })
    const { resolve } = traversal(validate)
    const Form = configure(branching(resolve), drafts(), field(predicate(pathEq('')))(() => ({ value }) => String(value)))
    const html = renderToStaticMarkup(createElement(Form, { value: 42, onChange() {} }))
    if (html !== '42') throw Error('Unexpected server output: ' + html)
  `)
  run(process.execPath, 'node_modules/typescript/bin/tsc', '--strict', '--module', 'NodeNext', '--target', 'ES2022', 'consumer.mts')
  run(process.execPath, 'consumer.mjs')
}

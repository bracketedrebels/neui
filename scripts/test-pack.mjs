import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkForms } from './check-form-packages.mjs'

const folder = await mkdtemp(join(tmpdir(), 'neui-pack-'))
try {
  const forms = new Map()
  for (const name of ['i18n', 'leaving', 'landscape', 'focus-tracker', 'cli', 'json-schema', 'morph', 'morph-branching']) {
    const output = execFileSync('npm', [
      'pack', '--workspace', './packages/' + name, '--pack-destination', folder, '--json', '--silent',
    ], { encoding: 'utf8' })
    const [{ filename }] = JSON.parse(output)
    if (['json-schema', 'morph', 'morph-branching'].includes(name)) forms.set(name, join(folder, filename))
    if (name === 'morph' || name === 'morph-branching') continue
    const fixture = ['packages/' + name + '/tests/packed.mjs', join(folder, filename)]
    execFileSync(process.execPath, fixture, { stdio: 'inherit' })
    if (name === 'leaving' || name === 'i18n') execFileSync(process.execPath, [...fixture, '8.4.2'], { stdio: 'inherit' })
  }
  checkForms(folder, forms)
} finally {
  await rm(folder, { recursive: true, force: true })
}

if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
  const response = await fetch('https://registry.npmjs.org/neuicli')
  console.log('neuicli registry status', response.status)
  if (response.status !== 404) throw Error('Check npm name before merging')
  for (const text of ['scope:neui-tools', '@neui-tools']) {
    const response = await fetch('https://registry.npmjs.org/-/v1/search?' + new URLSearchParams({ text, size: '250' }))
    const { total, objects } = await response.json()
    console.log(text, total, objects.filter(item => item.package.name.startsWith('@neui-tools/')).map(item => item.package.name))
  }
  console.log('Live catalog:', execFileSync(process.execPath, ['packages/cli/cli.js', 'list'], { encoding: 'utf8' }))
  console.log('Live README bytes:', execFileSync(process.execPath, ['packages/cli/cli.js', 'readme', 'morph']).length)
}

import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkForms } from './check-form-packages.mjs'

if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
  for (const suffix of ['-/org/neui-tools/package?format=cli','-/org/neui-tools/package','-/v1/search?text=%40neui-tools%2F&size=100','-/v1/search?text=%40neui-tools%2Ficons&size=100','@neui-tools%2ficons/latest','@neui-tools%2fmorph/latest','@neui-tools%2fmorph']) {
    const response = await fetch('https://registry.npmjs.org/' + suffix)
    const data = await response.json().catch(() => ({}))
    console.log('probe', suffix, response.status, data.total, data.objects?.filter(i=>i.package.name.startsWith('@neui-tools/')).map(i=>i.package.name).join(','), Object.keys(data).filter(n=>n.startsWith('@neui-tools/')).join(','), data.name, data.neui?.install?.version, data.readme?.length)
  }
}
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

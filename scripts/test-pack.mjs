import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkForms } from './check-form-packages.mjs'

const folder = await mkdtemp(join(tmpdir(), 'neui-pack-'))
try {
  const forms = new Map()
  for (const name of ['i18n', 'leaving', 'landscape', 'focus-tracker', 'cli', 'json-schema', 'json-schema-import', 'morph', 'morph-branching']) {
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

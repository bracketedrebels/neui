import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const folder = await mkdtemp(join(tmpdir(), 'neui-pack-'))
try {
  for (const name of ['i18n', 'leaving', 'landscape', 'focus-tracker', 'cli', 'json-schema']) {
    const output = execFileSync('npm', [
      'pack', '--workspace', '@neui-tools/' + name, '--pack-destination', folder, '--json', '--silent',
    ], { encoding: 'utf8' })
    const [{ filename }] = JSON.parse(output)
    const fixture = ['packages/' + name + '/tests/packed.mjs', join(folder, filename)]
    execFileSync(process.execPath, fixture, { stdio: 'inherit' })
    if (name === 'leaving' || name === 'i18n') execFileSync(process.execPath, [...fixture, '8.4.2'], { stdio: 'inherit' })
  }
} finally {
  await rm(folder, { recursive: true, force: true })
}

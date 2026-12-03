import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const folder = await mkdtemp(join(tmpdir(), 'neui-pack-'))
try {
  for (const name of ['leaving', 'landscape']) {
    const output = execFileSync('npm', [
      'pack', '--workspace', '@neui-tools/' + name, '--pack-destination', folder, '--json', '--silent',
    ], { encoding: 'utf8' })
    const [{ filename }] = JSON.parse(output)
    execFileSync(process.execPath, ['packages/' + name + '/tests/packed.mjs', join(folder, filename)], { stdio: 'inherit' })
  }
} finally {
  await rm(folder, { recursive: true, force: true })
}

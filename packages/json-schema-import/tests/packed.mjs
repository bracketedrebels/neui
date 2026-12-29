import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const consumer = await mkdtemp(join(tmpdir(), 'schema-import-'))
const run = (bin, ...args) => execFileSync(bin, args, { cwd: consumer, encoding: 'utf8' })
try {
  const [archive] = process.argv[2] ? [{ filename: resolve(process.argv[2]) }] :
    JSON.parse(execFileSync('npm', ['pack', '--silent', '--json', '--pack-destination', consumer], { cwd: root }))
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  await writeFile(join(consumer, 'package.json'), JSON.stringify({
    private: true, type: 'module',
    dependencies: { '@neui-tools/json-schema': manifest.dependencies['@neui-tools/json-schema'] },
    devDependencies: { ...manifest.devDependencies, [manifest.name]: 'file:' + archive.filename },
  }))
  run('npm', 'install', '--prefer-offline', '--ignore-scripts', '--no-audit', '--no-fund')
  for (const file of ['tsconfig.json', 'consumer.ts', 'example.schema.yaml', 'vite.mjs']) {
    await copyFile(new URL(file, import.meta.url), join(consumer, file))
  }
  await copyFile(join(consumer, 'example.schema.yaml'), join(consumer, 'example.schema.yml'))
  const args = ['node_modules/typescript/bin/tsc', '--runExternalCode', '--pretty', 'false']
  run(process.execPath, ...args)
  run(process.execPath, 'vite.mjs')
  await writeFile(join(consumer, 'example.schema.yaml'), 'title: 🙂\ntype: number\nminimum: 8\nmaximum: 7\n')
  const invalid = spawnSync(process.execPath, args, { cwd: consumer, encoding: 'utf8' })
  assert.notEqual(invalid.status, 0)
  assert.match(invalid.stdout, /example.schema.yaml\(4,10\).*Empty number range/)
  run(process.execPath, 'vite.mjs', 'invalid')
} finally {
  await rm(consumer, { recursive: true, force: true })
}

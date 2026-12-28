import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const packageRoot = fileURLToPath(new URL('../', import.meta.url))
const consumer = await mkdtemp(join(tmpdir(), 'json-schema-consumer-'))
const require = createRequire(import.meta.url)
const compiler = resolve(dirname(require.resolve('typescript/package.json')), require('typescript/package.json').bin.tsc)
const fixtures = ['schema.mts', 'inference.mts', 'commonjs.cts']

try {
  let archive
  if (process.argv[2]) {
    archive = resolve(process.argv[2])
  } else {
    execFileSync('npm', ['pack', '--offline', '--pack-destination', consumer], {
      cwd: packageRoot,
      stdio: 'inherit',
    })
    const [filename] = await readdir(consumer)
    archive = join(consumer, filename)
  }
  const names = (await readdir(new URL('../src/normalizers/', import.meta.url)))
    .filter(file => file.endsWith('.ts'))
    .map(file => file.slice(0, -3))
  const { everythingSteps } = require('../dist/everythingSteps.js')
  const steps = names.filter(name => name !== 'everything')
  const missing = steps.filter(name => !everythingSteps.includes(require('../dist/normalizers/' + name + '.js')[name]))
  assert.deepEqual(missing, [], 'Add missing normalizers to everythingSteps')
  assert.equal(everythingSteps.length, steps.length, 'Include each normalizer exactly once')

  await writeFile(join(consumer, 'package.json'), JSON.stringify({
    private: true,
    devDependencies: { ajv: require('../package.json').devDependencies.ajv },
    dependencies: { '@neui-tools/json-schema': 'file:' + archive },
  }))
  execFileSync('npm', ['install', '--prefer-offline', '--ignore-scripts', '--no-audit', '--no-fund'], {
    cwd: consumer,
    stdio: 'inherit',
  })
  const runtime = 'index.test.mjs'
  await copyFile(new URL('../src/' + runtime, import.meta.url), join(consumer, runtime))
  execFileSync(process.execPath, [runtime], { cwd: consumer, stdio: 'inherit' })
  execFileSync(process.execPath, ['-e',
    "const assert = require('node:assert/strict');" +
    "const api = require('@neui-tools/json-schema');" +
    "assert.equal(api.traversal(() => () => []).define(true), null);" +
    "for (const name of " + JSON.stringify(names) + ") {" +
    "  const step = require('@neui-tools/json-schema/normalizers/' + name)[name];" +
    "  assert.equal(typeof step, 'function'); assert.equal(step, api[name]);" +
    "}",
  ], { cwd: consumer, stdio: 'inherit' })
  for (const name of fixtures) {
    await copyFile(new URL(name, import.meta.url), join(consumer, name))
  }
  execFileSync(process.execPath, [
    compiler, '--noEmit', '--strict', '--exactOptionalPropertyTypes',
    '--module', 'NodeNext', '--target', 'ES2022', ...fixtures,
  ], { cwd: consumer, stdio: 'inherit' })
} finally {
  await rm(consumer, { recursive: true, force: true })
}

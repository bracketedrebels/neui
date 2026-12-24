import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'

/** Select only first releases of known public workspaces. */
export function selectPackages(known, { assets }) {
  const names = new Set()
  for (const { name, manual } of assets) {
    if (manual !== true) continue
    if (!known.has(name) || (name !== 'neuicli' && !/^@neui-tools\/[a-z0-9-]+$/.test(name))) throw Error('Unexpected package ' + name)
    names.add(name)
  }
  return [...names]
}

/** Keep all existing trust relationships intact, including nonstandard ones. */
export function classify(output) {
  const raw = output.trim()
  if (!raw) return 'missing'
  // npm 11 prints one JSON object per publisher, separated by whitespace.
  let value
  try {
    value = JSON.parse(raw)
  } catch {
    return 'review'
  }
  if (Array.isArray(value) && !value.length) return 'missing'
  const items = Array.isArray(value) ? value : [value]
  const [entry] = items
  return items.length === 1 &&
    entry?.type === 'github' &&
    entry.repository === repo &&
    entry.file === workflow &&
    !entry.environment &&
    entry.permissions?.includes('createPackage')
    ? 'configured'
    : 'review'
}

const repo = 'bracketedrebels/neui'
const workflow = 'release.yml'
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const npm = (...args) =>
  execFileSync(
    process.execPath,
    [process.env.npm_execpath, 'trust', ...args, '--registry=https://registry.npmjs.org/'],
    {
      encoding: 'utf8',
      stdio: args[0] === 'list' ? ['inherit', 'pipe', 'inherit'] : 'inherit',
    },
  )

if (import.meta.main) {
  const [path, flag, ...rest] = process.argv.slice(2)
  if (!path || (flag && flag !== '--apply') || rest.length || !process.env.npm_execpath)
    throw Error('Usage: npm run trust:release -- ./release.json [--apply]')
  const known = new Set(
    readdirSync('packages')
      .map((dir) => read('packages/' + dir + '/package.json'))
      .filter((pkg) => !pkg.private)
      .map((pkg) => pkg.name),
  )
  const names = selectPackages(known, read(path))
  if (!names.length) console.log('No first releases')
  const inspect = (name) => classify(npm('list', name, '--json', '--prefer-online'))
  for (const [index, name] of names.entries()) {
    if (index) await wait(2000)
    const status = inspect(name)
    console.log(name, status, repo, workflow)
    if (status === 'review') process.exitCode = 1
    if (status !== 'missing' || flag !== '--apply') continue
    await wait(2000)
    npm('github', name, '--repo=' + repo, '--file=' + workflow, '--allow-publish', '--yes')
    await wait(2000)
    if (inspect(name) !== 'configured') throw Error('Check npm trust list ' + name)
    console.log(name, 'verified')
  }
}

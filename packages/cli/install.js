import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import semver from 'semver'
import ts from 'typescript'
import { app, read } from './config.js'

export async function list() {
  const registry = registryUrl()
  const catalog = await request(registry, '-/org/neui-tools/package')
  if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog)) throw Error('Invalid npm organization response')
  const pending = Object.keys(catalog).filter(name => name.startsWith(scope) && validName(name.slice(scope.length)))
  const available = []
  async function check() {
    while (pending.length) {
      const name = pending.pop()
      const manifest = await request(registry, name.replace('/', '%2f') + '/latest')
      if (!manifest) continue
      try { strategy(manifest, name) } catch { continue }
      available.push(name.slice(scope.length))
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, pending.length) }, check))
  return available.sort()
}

export async function readme(short) {
  if (!validName(short)) throw Error('Expected a utility name. Run list for available packages.')
  const name = scope + short
  const pkg = await request(registryUrl(), name.replace('/', '%2f'))
  if (pkg?.name !== name || typeof pkg.readme !== 'string' || !pkg.readme.trim() || pkg.readme === 'ERROR: No README data found!') {
    throw Error('No README available on npm for ' + name)
  }
  return pkg.readme
}

export function install(args, appManifest) {
  const requests = new Map()
  for (const arg of args) {
    const [short, version, ...extra] = arg.split('@')
    if (!validName(short) || extra.length || (version !== undefined && version !== 'latest' && (!semver.valid(version) || semver.valid(version) !== version))) {
      throw Error('Expected name, name@version or name@latest. Run list for available packages.')
    }
    const name = scope + short
    if (requests.has(name) && requests.get(name) !== version) throw Error('Conflicting versions for ' + name)
    requests.set(name, version)
  }
  const plans = []
  for (const [name, version] of requests) {
    const declared = appManifest.dependencies?.[name] ?? appManifest.devDependencies?.[name] ?? appManifest.optionalDependencies?.[name]
    let local = installed(name)
    if (!version && declared && !local) {
      npm(['install'])
      local = installed(name)
      if (!local) throw Error('npm did not restore ' + name)
    }
    const useLocal = local && (version ? local.manifest.version === version : declared || local.linked)
    const metadata = useLocal ? local.manifest : JSON.parse(npm(['view', name + '@' + (version ?? 'latest'), '--json'], true))
    if (version && version !== 'latest' && metadata.version !== version) throw Error('Could not resolve ' + name + '@' + version)
    const spec = strategy(metadata, name)
    const current = appManifest[spec.dependency]?.[name]
    plans.push({ name, version: metadata.version, spec, write: !current || (version && current !== metadata.version) || !useLocal })
  }
  for (const section of ['dependencies', 'devDependencies']) {
    const group = plans.filter(p => p.write && p.spec.dependency === section)
    if (group.length) npm(['install', '--save-exact', section === 'dependencies' ? '--save-prod' : '--save-dev', ...group.map(p => p.name + '@' + p.version)])
  }
  return plans.map(plan => {
    const actual = installed(plan.name)?.manifest
    if (actual?.version !== plan.version || !isDeepStrictEqual(plan.spec, strategy(actual, plan.name))) throw Error('Installed manifest differs from the installation plan for ' + plan.name)
    return plan.spec
  })
}

const scope = '@neui-tools/'
// Never treat the legacy scoped installer as an application utility, even if its metadata changes.
const validName = short => typeof short === 'string' && short !== 'cli' && /^[a-z0-9][a-z0-9._-]*$/.test(short)
function registryUrl() {
  if (typeof globalThis.fetch !== 'function' || typeof globalThis.AbortSignal?.timeout !== 'function') {
    throw Error('Registry commands require fetch and AbortSignal.timeout. Check your Node.js runtime and startup options.')
  }
  const key = scope.slice(0, -1) + ':registry'
  const config = npm(['config', 'get', key, 'registry', '--workspaces=false', '--loglevel=error'], true)
  const lines = config.trim().split(/\r?\n/)
  const value = name => lines.find(line => line.startsWith(name + '='))?.slice(name.length + 1)
  const scoped = value(key)
  const registry = scoped && scoped !== 'undefined' ? scoped : value('registry')
  if (!registry) throw Error('Could not read the npm registry configuration.')
  return registry.replace(/\/?$/, '/')
}

async function request(registry, path) {
  const response = await fetch(new URL(path, registry), { signal: AbortSignal.timeout(15000) })
  if (response.status === 404 && !path.startsWith('-/')) return
  if (!response.ok) throw Error('npm registry returned HTTP ' + response.status)
  return response.json()
}

// Earlier releases of these runtime libraries shipped without installation metadata.
const legacyRuntime = new Set(['@neui-tools/morph', '@neui-tools/morph-branching', '@neui-tools/json-schema'])

function npm(args, capture = false) {
  const options = { encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit' }
  if (process.env.npm_execpath?.endsWith('npm-cli.js')) return execFileSync(process.execPath, [process.env.npm_execpath, ...args], options)
  return execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, { ...options, shell: process.platform === 'win32' })
}

function installed(name) {
  for (let dir = app; ; dir = dirname(dir)) {
    const folder = join(dir, 'node_modules', name)
    const file = join(folder, 'package.json')
    if (existsSync(file)) return { manifest: JSON.parse(read(file)), linked: lstatSync(folder).isSymbolicLink() }
    if (dirname(dir) === dir) return
  }
}

// Only validated data reaches the source editors. Unknown keys require a newer contract.
function strategy(manifest, name) {
  const spec = legacyRuntime.has(name) && manifest.neui === undefined
    ? { version: 1, dependency: 'dependencies' }
    : manifest.neui?.install
  const fail = () => { throw Error(name + '@' + manifest.version + ' has no supported neui.install v1 strategy. Follow the installation instructions for that version.') }
  const fields = (obj, allowed) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) || Object.keys(obj).some(k => !allowed.includes(k))) fail()
  }
  const identifier = value => typeof value === 'string' && /^[A-Za-z_$][\w$]*$/.test(value) && ts.stringToToken(value) === undefined
  const entry = value => typeof value === 'string' && (value === name ||
    value.startsWith(name + '/') && value.slice(name.length + 1).split('/').every(part => /^[\w-][\w.-]*$/.test(part)))
  fields(spec, ['version', 'dependency', 'vite', 'typescript', 'tailwind'])
  if (manifest.name !== name || !semver.valid(manifest.version) || spec.version !== 1 || !['dependencies', 'devDependencies'].includes(spec.dependency)) fail()
  if ('vite' in spec) {
    fields(spec.vite, ['from', 'export', 'local'])
    if (!entry(spec.vite.from) || !identifier(spec.vite.local) || !(spec.vite.export === 'default' || identifier(spec.vite.export))) fail()
  }
  if ('tailwind' in spec) {
    fields(spec.tailwind, ['import', 'generated'])
    if ('generated' in spec.tailwind && (typeof spec.tailwind.generated !== 'string' ||
      !/^[a-z][a-z0-9-]*\.generated\.css$/.test(spec.tailwind.generated))) fail()
    if (!entry(spec.tailwind.import)) fail()
  }
  if ('typescript' in spec) {
    const t = spec.typescript
    fields(t, ['plugin', 'reference', 'settings', 'contentMapper'])
    if ('contentMapper' in t) {
      const mapper = manifest.typescript?.contentMapper
      if (t.contentMapper !== true || t.plugin || t.reference || t.settings ||
          !Array.isArray(mapper?.exec) || !mapper.exec.length || !mapper.exec.every(value => typeof value === 'string' && value)) fail()
      return { ...spec, typescript: { contentMapper: name } }
    }
    if ((!t.plugin && !t.reference) || ('plugin' in t && !entry(t.plugin)) || ('reference' in t && !entry(t.reference))) fail()
    if ('settings' in t) {
      const s = t.settings
      fields(s, ['file', 'projectKey', 'sourceKey', 'referenceWhen'])
      if (!/^[\w-]+(?:\.[\w-]+)*\.json$/.test(s.file) || !identifier(s.projectKey) || !identifier(s.sourceKey)) fail()
      if ('referenceWhen' in s) {
        const c = s.referenceWhen
        fields(c, ['key', 'equals', 'otherwise'])
        if (!identifier(c.key) || typeof c.equals !== 'string' || typeof c.otherwise !== 'string') fail()
      }
    }
  }
  return spec
}

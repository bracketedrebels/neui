import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parse } from 'yaml'

/**
 * Discover package guides and validate the extension graph before Storybook starts.
 * Directories correspond to workspace directories; identity comes from package.json.
 * @param {string} appDirectory Storybook workspace directory.
 * @returns {import('./guide-graph.mjs').Guide[]}
 */
export function discoverGuides(appDirectory) {
  const directory = join(appDirectory, 'guides')
  const packages = resolve(appDirectory, '../../packages')
  const guides = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const folder = entry.name
    const pkg = readJson(join(packages, folder, 'package.json'))
    if (typeof pkg.name !== 'string' || !pkg.name) throw Error('Missing package name: ' + folder)
    readGuideTree(directory, folder, pkg.name, guides)
  }
  return validateGuides(guides)
}

/**
 * Validate identities, routes, parent references and cycles, then sort deterministically.
 * @param {import('./guide-graph.mjs').Guide[]} guides
 */
export function validateGuides(guides) {
  const byName = new Map()
  const byId = new Set()
  for (const guide of guides) {
    if (byName.has(guide.key)) throw Error('Duplicate guide package: ' + guide.key)
    if (byId.has(guide.id)) throw Error('Duplicate guide route: ' + guide.id)
    byName.set(guide.key, guide)
    byId.add(guide.id)
  }
  for (const guide of guides) {
    const seen = new Set()
    let node = guide
    while (node) {
      if (seen.has(node.key)) throw Error('Cyclic guide extends: ' + node.key)
      seen.add(node.key)
      if (!node.extends) break
      const parent = byName.get(node.extends)
      if (!parent) throw Error('Unknown guide parent: ' + node.extends + ' for ' + node.key)
      node = parent
    }
  }
  return [...guides].sort((a, b) => a.title.localeCompare(b.title, 'en') || a.key.localeCompare(b.key, 'en'))
}

/**
 * Verify that every discovered guide has its stable route in the built Storybook index.
 * @param {import('./guide-graph.mjs').Guide[]} guides
 * @param {{ entries: Record<string, { type: string, title: string, name: string, importPath: string }> }} index
 */
export function validateGuideIndex(guides, index) {
  const expected = new Set(guides.map(guide => guide.id))
  for (const guide of guides) {
    const entry = index.entries[guide.id]
    if (!entry || entry.type !== 'docs' || entry.title !== 'Utilities/' + guide.title || entry.name !== 'Docs'
      || entry.importPath !== './guides/' + guide.folder + '/overview.mdx')
      throw Error('Storybook guide route mismatch: ' + guide.id + ' — check the MDX Meta title and name="Docs"')
  }
  for (const [id, entry] of Object.entries(index.entries)) {
    if (entry.type === 'docs' && entry.title.startsWith('Utilities/') && !expected.has(id))
      throw Error('Unexpected Storybook guide route: ' + id)
  }
}

function readGuideTree(directory, folder, packageName, guides, child = '') {
  const relative = child ? folder + '/' + child : folder
  const location = join(directory, relative)
  const manifest = readManifest(location)
  if (!manifest || typeof manifest !== 'object' || Object.keys(manifest).some(key => !['title', 'headline', 'description', 'extends'].includes(key))
    || typeof manifest.title !== 'string' || !manifest.title.trim()
    || typeof manifest.headline !== 'string' || !manifest.headline.trim()
    || typeof manifest.description !== 'string' || !manifest.description.trim()
    || (Object.hasOwn(manifest, 'extends') && (typeof manifest.extends !== 'string' || !manifest.extends.trim())))
    throw Error('Invalid guide manifest: ' + relative)
  if (!existsSync(join(location, 'overview.mdx'))) throw Error('Missing overview.mdx: ' + relative)
  if (child && !manifest.extends) throw Error('Bundled guide must declare extends: ' + relative)
  guides.push({ folder: relative, packageName, key: child ? packageName + '#' + child : packageName, title: manifest.title,
    headline: manifest.headline, description: manifest.description,
    id: 'utilities-' + slug(manifest.title) + '--docs',
    ...(manifest.extends ? { extends: manifest.extends } : {}) })
  for (const entry of readdirSync(location, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const nested = child ? child + '/' + entry.name : entry.name
    if (manifestFiles(join(location, entry.name)).length) readGuideTree(directory, folder, packageName, guides, nested)
  }
}

function manifestFiles(directory) {
  return ['manifest.json', 'manifest.yaml', 'manifest.yml'].map(name => join(directory, name)).filter(existsSync)
}

function readManifest(directory) {
  const files = manifestFiles(directory)
  if (files.length !== 1) throw Error('Expected exactly one guide manifest: ' + directory)
  return files[0].endsWith('.json') ? readJson(files[0]) : parse(readFileSync(files[0], 'utf8'), { maxAliasCount: 0 })
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function slug(title) {
  const value = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  if (!value) throw Error('Guide title must have a URL slug: ' + title)
  return value
}

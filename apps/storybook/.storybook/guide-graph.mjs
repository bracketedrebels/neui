import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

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
    const location = join(directory, folder)
    const manifest = readJson(join(location, 'manifest.json'))
    const pkg = readJson(join(packages, folder, 'package.json'))
    if (typeof pkg.name !== 'string' || !pkg.name) throw Error('Missing package name: ' + folder)
    if (!manifest || typeof manifest !== 'object' || Object.keys(manifest).some(key => !['title', 'extends'].includes(key))
      || typeof manifest.title !== 'string' || !manifest.title.trim()
      || (Object.hasOwn(manifest, 'extends') && (typeof manifest.extends !== 'string' || !manifest.extends.trim())))
      throw Error('Invalid guide manifest: ' + folder)
    if (!existsSync(join(location, 'overview.mdx'))) throw Error('Missing overview.mdx: ' + folder)
    guides.push({ folder, packageName: pkg.name, title: manifest.title,
      id: 'utilities-' + slug(manifest.title) + '--docs',
      ...(manifest.extends ? { extends: manifest.extends } : {}) })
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
    if (byName.has(guide.packageName)) throw Error('Duplicate guide package: ' + guide.packageName)
    if (byId.has(guide.id)) throw Error('Duplicate guide route: ' + guide.id)
    byName.set(guide.packageName, guide)
    byId.add(guide.id)
  }
  for (const guide of guides) {
    const seen = new Set()
    let node = guide
    while (node) {
      if (seen.has(node.packageName)) throw Error('Cyclic guide extends: ' + node.packageName)
      seen.add(node.packageName)
      if (!node.extends) break
      const parent = byName.get(node.extends)
      if (!parent) throw Error('Unknown guide parent: ' + node.extends + ' for ' + node.packageName)
      node = parent
    }
  }
  return [...guides].sort((a, b) => a.title.localeCompare(b.title, 'en') || a.packageName.localeCompare(b.packageName, 'en'))
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function slug(title) {
  const value = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  if (!value) throw Error('Guide title must have a URL slug: ' + title)
  return value
}

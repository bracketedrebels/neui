import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { discoverGuides, validateGuides, validateGuideIndex } from './guide-graph.mjs'
import { guideMetadata, renderSitemap } from './guide-seo.mjs'

test('discovers roots and nested extensions from independent package manifests', t => {
  const root = mkdtempSync(join(tmpdir(), 'guide-graph-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const app = join(root, 'apps', 'storybook')
  for (const [folder, name, title, parent] of [
    ['arbitrary', '@test/root', 'Root', undefined],
    ['child', '@test/extension', 'Extension', '@test/root'],
    ['nested', '@test/nested', 'Nested', '@test/extension'],
  ]) {
    const pkg = join(root, 'packages', folder)
    const docs = join(app, 'guides', folder)
    mkdirSync(pkg, { recursive: true })
    mkdirSync(docs, { recursive: true })
    writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name }))
    writeFileSync(join(docs, 'manifest.json'), JSON.stringify({ title, headline: title + ' headline', description: title + ' description', ...(parent ? { extends: parent } : {}) }))
    writeFileSync(join(docs, 'overview.mdx'), '# Example')
  }
  const bundled = join(app, 'guides', 'arbitrary', 'built-in')
  mkdirSync(bundled, { recursive: true })
  writeFileSync(join(bundled, 'manifest.json'), JSON.stringify({ title: 'Built in', headline: 'Bundled option', description: 'Bundled guide description', extends: '@test/root' }))
  writeFileSync(join(bundled, 'overview.mdx'), '# Bundled extension')
  const yamlGuide = join(app, 'guides', 'nested')
  rmSync(join(yamlGuide, 'manifest.json'))
  writeFileSync(join(yamlGuide, 'manifest.yaml'), 'title: Nested\nheadline: Nested headline\ndescription: Nested description\nextends: "@test/extension"\n')
  const graph = discoverGuides(app)
  assert.equal(graph.find(node => node.key === '@test/root#built-in').packageName, '@test/root')
  assert.equal(graph.find(node => node.key === '@test/root#built-in').extends, '@test/root')
  assert.deepEqual(graph.filter(node => !node.extends).map(node => node.packageName), ['@test/root'])
  assert.equal(graph.find(node => node.packageName === '@test/nested').extends, '@test/extension')
  assert.equal(graph.find(node => node.key === '@test/root').id, 'utilities-root--docs')
  assert.equal(graph.find(node => node.key === '@test/root').description, 'Root description')
  writeFileSync(join(yamlGuide, 'manifest.json'), '{}')
  assert.throws(() => discoverGuides(app), /exactly one guide manifest/)
  rmSync(join(yamlGuide, 'manifest.json'))
  writeFileSync(join(app, 'guides', 'child', 'manifest.json'), JSON.stringify({ title: 'Extension', headline: 'Extension headline', description: '', extends: '@test/root' }))
  assert.throws(() => discoverGuides(app), /Invalid guide manifest/)
  writeFileSync(join(app, 'guides', 'child', 'manifest.json'), '{"title":"Extension","headline":"Extension headline","description":"Description","kind":"extension"}')
  assert.throws(() => discoverGuides(app), /Invalid guide manifest/)
})

test('rejects duplicate identity, duplicate route, missing parent and cycles', () => {
  const guide = (packageName, id, parent) => ({ folder: id, title: id, packageName, key: packageName, id, ...(parent ? { extends: parent } : {}) })
  assert.throws(() => validateGuides([guide('a', 'one'), guide('a', 'two')]), /Duplicate guide package/)
  assert.throws(() => validateGuides([guide('a', 'one'), guide('b', 'one')]), /Duplicate guide route/)
  assert.throws(() => validateGuides([guide('a', 'one', 'missing')]), /Unknown guide parent/)
  assert.throws(() => validateGuides([guide('a', 'one', 'b'), guide('b', 'two', 'a')]), /Cyclic guide extends/)
  assert.throws(() => validateGuides([guide('a', 'one', 'a')]), /Cyclic guide extends/)
})

test('validates the built index and rejects the implicit overview route', () => {
  const guide = { folder: 'root', title: 'Root', key: '@test/root', packageName: '@test/root', id: 'utilities-root--docs' }
  const doc = { type: 'docs', title: 'Utilities/Root', name: 'Docs', importPath: './guides/root/overview.mdx' }
  const entries = { [guide.id]: doc, 'utilities-root--example': { ...doc, type: 'story' } }
  assert.doesNotThrow(() => validateGuideIndex([guide], { entries }))
  assert.throws(() => validateGuideIndex([guide], { entries: { 'utilities-root--overview': { ...doc, name: 'overview' } } }), /route mismatch/)
  assert.throws(() => validateGuideIndex([guide], { entries: { ...entries, 'utilities-root--overview': { ...doc, name: 'overview' } } }), /Unexpected Storybook guide route/)
})

test('metadata and sitemap share canonical paths without story or section variants', () => {
  const site = { url: 'https://example.test/project/', name: 'Docs' }
  const guide = { id: 'utilities-root--docs', title: 'Root', headline: 'Useful controls', description: 'A & B' }
  const second = { ...guide, id: 'utilities-extension--docs' }
  assert.deepEqual(guideMetadata(site)(guide), {
    title: 'Root · Useful controls · Docs',
    description: 'A & B',
    canonical: 'https://example.test/project/?path=/docs/utilities-root--docs',
  })
  assert.equal(renderSitemap(site)([guide, second]), '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + '  <url><loc>https://example.test/project/?path=/docs/utilities-root--docs</loc></url>\n'
    + '  <url><loc>https://example.test/project/?path=/docs/utilities-extension--docs</loc></url>\n'
    + '</urlset>\n')
})

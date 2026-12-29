import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { discoverGuides, validateGuides, validateGuideIndex } from './guide-graph.mjs'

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
    writeFileSync(join(docs, 'manifest.json'), JSON.stringify({ title, ...(parent ? { extends: parent } : {}) }))
    writeFileSync(join(docs, 'overview.mdx'), '# Example')
  }
  const bundled = join(app, 'guides', 'arbitrary', 'built-in')
  mkdirSync(bundled, { recursive: true })
  writeFileSync(join(bundled, 'manifest.json'), JSON.stringify({ title: 'Built in', extends: '@test/root' }))
  writeFileSync(join(bundled, 'overview.mdx'), '# Bundled extension')
  const graph = discoverGuides(app)
  assert.equal(graph.find(node => node.key === '@test/root#built-in').packageName, '@test/root')
  assert.equal(graph.find(node => node.key === '@test/root#built-in').extends, '@test/root')
  assert.deepEqual(graph.filter(node => !node.extends).map(node => node.packageName), ['@test/root'])
  assert.equal(graph.find(node => node.packageName === '@test/nested').extends, '@test/extension')
  assert.equal(graph.find(node => node.key === '@test/root').id, 'utilities-root--docs')
  writeFileSync(join(app, 'guides', 'child', 'manifest.json'), '{"title":"Extension","kind":"extension"}')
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

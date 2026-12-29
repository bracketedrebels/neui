import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAgentDocs, renderGuideMarkdown, renderLlms } from './agent-docs.mjs'

const site = { url: 'https://example.test/project/', name: 'Docs', description: 'Useful documentation' }
const root = { folder: 'root', title: 'Root', headline: 'Controls', description: 'Core', key: '@test/root', packageName: '@test/root', id: 'utilities-root--docs' }
const child = { folder: 'root/child', title: 'Child', headline: 'Extra', description: 'Extension', key: '@test/root#child', packageName: '@test/root', id: 'utilities-child--docs', extends: root.key }
const guides = [root, child]
const txt = value => ({ type: 'text', value })
const para = (...children) => ({ type: 'paragraph', children })
const jsx = (name, children = [], attributes = []) => ({ type: 'mdxJsxFlowElement', name, children, attributes })
const attr = (name, value) => ({ type: 'mdxJsxAttribute', name, value })
const expr = expression => ({ type: 'mdxJsxAttributeValueExpression', data: { estree: { body: [{ expression }] } } })
const identifier = name => ({ type: 'Identifier', name })
const raw = { type: 'mdxjsEsm', data: { estree: { body: [{ type: 'ImportDeclaration', source: { value: './example.ts?raw' }, specifiers: [{ type: 'ImportDefaultSpecifier', local: identifier('example') }] }] } } }

test('index uses the discovered graph, canonical Markdown paths and extension relationships', () => {
  const index = renderLlms(site)(guides)
  assert.match(index, /## Core libraries\n\n- \[Root\]\(https:\/\/example.test\/project\/docs\/root.md\): Core/)
  assert.match(index, /## Extensions\n\n- \[Child\]\(https:\/\/example.test\/project\/docs\/root\/child.md\): Extension Extends Root\./)
})

test('keeps fenced examples and tables, unwraps layout and safely resolves source blocks', () => {
  const tree = { type: 'root', children: [
    raw, jsx('Meta'), jsx('h1', [txt('Guide')]),
    jsx('div', [
      { type: 'heading', depth: 2, children: [txt('Installation')] },
      { type: 'code', lang: 'tsx', value: 'import x from "x"\n<Example />' },
      { type: 'table', align: [null], children: ['Name', 'Value'].map(value => ({ type: 'tableRow', children: [{ type: 'tableCell', children: [txt(value)] }] })) },
      para({ type: 'link', url: './iframe.html?id=example', children: [txt('Demo')] }),
      jsx('details', [jsx('summary', [txt('Example source')]), jsx('Source', [], [attr('code', expr(identifier('example'))), attr('language', 'ts')])]),
      jsx('Story'),
    ]),
  ] }
  const before = JSON.stringify(tree)
  const render = renderGuideMarkdown({ site, guides, readSource: () => (path, kind) => {
    assert.equal(path, './example.ts?raw')
    assert.equal(kind, 'raw')
    return 'const value = 42'
  } })
  const result = render(root)(tree)
  assert.equal(JSON.stringify(tree), before)
  assert.match(result, /# Guide\n/)
  assert.match(result, /Package: `@test\/root`/)
  assert.match(result, /Extensions: \[Child\]\(https:\/\/example.test\/project\/docs\/root\/child.md\)/)
  assert.ok(result.includes('\x60\x60\x60tsx\nimport x from "x"\n<Example />\n\x60\x60\x60'))
  assert.match(result, /\| Name\s*\|/)
  assert.match(result, /https:\/\/example.test\/project\/iframe.html\?id=example/)
  assert.match(result, /### Example source/)
  assert.ok(result.includes('\x60\x60\x60ts\nconst value = 42\n\x60\x60\x60'))
  assert.match(result, /\[Open interactive example\]/)
  assert.doesNotMatch(result, /<Meta|<Source|<Story|<div/)
  assert.throws(() => render(root)({ type: 'root', children: [jsx('Source', [], [attr('code', expr({ type: 'CallExpression', callee: identifier('danger'), arguments: [] }))])] }), /Unsupported Source expression/)
})

test('emits one Markdown asset per graph node and fails when a guide has not been compiled', t => {
  const app = mkdtempSync(join(tmpdir(), 'agent-docs-'))
  t.after(() => rmSync(app, { recursive: true, force: true }))
  for (const guide of guides) {
    const directory = join(app, 'guides', guide.folder)
    mkdirSync(directory, { recursive: true })
    writeFileSync(join(directory, 'overview.mdx'), '# ' + guide.title)
  }
  const { remarkPlugin, vitePlugin } = createAgentDocs({ appDirectory: app, site, guides })
  const files = new Map()
  const sink = { emitFile(file) { files.set(file.fileName, file.source) } }
  assert.throws(() => vitePlugin.generateBundle.call(sink), /Missing agent Markdown/)
  const capture = remarkPlugin()
  for (const guide of guides) capture({ type: 'root', children: [{ type: 'heading', depth: 1, children: [txt(guide.title)] }] }, { value: '# ' + guide.title })
  vitePlugin.generateBundle.call(sink)
  assert.deepEqual([...files.keys()], ['docs/root.md', 'docs/root/child.md', 'llms.txt'])
  assert.match(files.get('docs/root/child.md'), /Extends: \[Root\]/)
})

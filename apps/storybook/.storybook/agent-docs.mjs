import { readFileSync, realpathSync } from 'node:fs'
import { basename, isAbsolute, relative, resolve } from 'node:path'
import { gfmToMarkdown } from 'mdast-util-gfm'
import { toMarkdown } from 'mdast-util-to-markdown'
import { guideMetadata, markdownPath, markdownUrl } from './guide-seo.mjs'

/**
 * Capture the MDX trees that Storybook already compiles and emit their Markdown
 * representations as ordinary build assets. Fail if a discovered guide is missing.
 * @param {{ appDirectory: string, site: object, guides: object[] }} options
 */
export function createAgentDocs({ appDirectory, site, guides }) {
  const sources = new Map()
  const rendered = new Map()
  for (const guide of guides) {
    const path = resolve(appDirectory, 'guides', guide.folder, 'overview.mdx')
    const key = normalize(readFileSync(path, 'utf8'))
    if (sources.has(key)) throw Error('Identical MDX sources cannot be identified: ' + path)
    sources.set(key, guide)
  }
  const render = renderGuideMarkdown({ site, guides, readSource: sourceReader(appDirectory) })
  return {
    remarkPlugin() {
      return (tree, file) => {
        // Storybook's Vite MDX compiler passes source text (not necessarily a file path).
        const guide = sources.get(normalize(String(file.value)))
        if (guide) rendered.set(guide.key, render(guide)(tree))
      }
    },
    vitePlugin: {
      name: 'neui-agent-docs',
      apply: 'build',
      generateBundle() {
        for (const guide of guides) {
          const source = rendered.get(guide.key)
          if (!source) throw Error('Missing agent Markdown for ' + guide.key)
          this.emitFile({ type: 'asset', fileName: markdownPath(guide), source })
        }
        this.emitFile({ type: 'asset', fileName: 'llms.txt', source: renderLlms(site)(guides) })
      },
    },
  }
}

/** Generate the small agent index from the same graph as the HTML navigation and sitemap. */
export const renderLlms = site => guides => {
  const url = markdownUrl(site)
  const link = guide => '- [' + label(guide.title) + '](' + url(guide) + '): ' + oneLine(guide.description)
  const roots = guides.filter(guide => !guide.extends)
  const extensions = guides.filter(guide => guide.extends)
  const sections = [
    '# ' + site.name,
    '> ' + oneLine(site.description),
    'Base URL: ' + site.url,
    ...(site.repository ? ['[Project source repository](' + site.repository + ')'] : []),
    'Each Markdown guide contains installation, API examples and a link to the interactive documentation. Extensions declare the guide they extend. Check the installed npm version before applying an example.',
    '## Core libraries\n\n' + roots.map(link).join('\n'),
  ]
  if (extensions.length) sections.push('## Extensions\n\n' + extensions.map(guide =>
    link(guide) + ' Extends ' + guides.find(parent => parent.key === guide.extends).title + '.').join('\n'))
  return sections.join('\n\n') + '\n'
}

/**
 * Convert a parsed MDX guide to Markdown without executing the MDX or altering its tree.
 * readSource resolves only explicitly supported Source block imports.
 */
export const renderGuideMarkdown = ({ site, guides, readSource }) => guide => tree => {
  const canonical = guideMetadata(site)(guide).canonical
  const url = markdownUrl(site)
  const imports = new Map()
  for (const node of tree.children) {
    if (node.type !== 'mdxjsEsm') continue
    for (const declaration of node.data?.estree?.body ?? []) {
      if (declaration.type !== 'ImportDeclaration') continue
      for (const item of declaration.specifiers) {
        if (item.type === 'ImportDefaultSpecifier') imports.set(item.local.name, declaration.source.value)
      }
    }
  }
  const context = { canonical, site, code: sourceCode(readSource(guide))(imports), guide }
  const body = asBlocks(tree.children.flatMap(convert(context)))
  const links = [
    { type: 'paragraph', children: [text('Package: '), { type: 'inlineCode', value: guide.packageName }, text('. '),
      link('npm README', 'https://www.npmjs.com/package/' + guide.packageName), text(' · '), link('Interactive guide', canonical)] },
  ]
  const parent = guides.find(candidate => candidate.key === guide.extends)
  if (parent) links.push(paragraph([text('Extends: '), link(parent.title, url(parent)), text('.')]))
  const children = guides.filter(candidate => candidate.extends === guide.key)
  if (children.length) links.push(paragraph([text('Extensions: '), ...children.flatMap((child, index) =>
    [...(index ? [text(', ')] : []), link(child.title, url(child))]), text('.')]))
  if (body[0]?.type === 'heading' && body[0].depth === 1) body.splice(1, 0, ...links)
  else body.unshift({ type: 'heading', depth: 1, children: [text(guide.title)] }, ...links)
  return toMarkdown({ type: 'root', children: body }, { extensions: [gfmToMarkdown({ tablePipeAlign: false })], fences: true })
}

const normalize = value => value.replaceAll('\r\n', '\n').trim()
const oneLine = value => value.replace(/\s+/g, ' ').trim()
const label = value => oneLine(value).replaceAll('\\', '\\\\').replaceAll('[', '\\[').replaceAll(']', '\\]')
const text = value => ({ type: 'text', value })
const link = (value, url) => ({ type: 'link', url, children: [text(value)] })
const paragraph = children => ({ type: 'paragraph', children })
const phrasing = new Set(['text', 'emphasis', 'strong', 'delete', 'inlineCode', 'break', 'link', 'image', 'linkReference', 'imageReference', 'footnoteReference'])
const containers = new Set(['div', 'details', 'section', 'article', 'main', 'aside', 'span', null])

function asBlocks(nodes) {
  const result = []
  let inline = []
  const flush = () => {
    if (inline.length) result.push(paragraph(inline))
    inline = []
  }
  for (const node of nodes) {
    if (phrasing.has(node.type)) inline.push(node)
    else { flush(); result.push(node) }
  }
  flush()
  return result
}

const asPhrasing = nodes => nodes.flatMap(node => node.type === 'paragraph' ? node.children : [node])

const convert = context => node => {
  const children = () => (node.children ?? []).flatMap(convert(context))
  if (node.type === 'mdxjsEsm') return []
  if (node.type === 'mdxFlowExpression' || node.type === 'mdxTextExpression') {
    if (!node.data?.estree?.body?.length && /^\s*\/\*[\s\S]*\*\/\s*$/.test(node.value ?? '')) return []
    throw Error('Unsupported MDX expression in ' + context.guide.folder)
  }
  if (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') {
    const { name } = node
    if (name === 'Meta') return []
    if (name === 'Source') return [{ type: 'code', lang: attribute(node, 'language')?.value ?? null, value: context.code(node) }]
    if (name === 'summary') return [{ type: 'heading', depth: 3, children: asPhrasing(children()) }]
    if (/^h[1-6]$/.test(name ?? '')) return [{ type: 'heading', depth: Number(name[1]), children: asPhrasing(children()) }]
    if (containers.has(name)) return children()
    if (name === 'a') {
      const href = attribute(node, 'href')?.value
      if (typeof href !== 'string') throw Error('Unsupported dynamic link in ' + context.guide.folder)
      return [{ type: 'link', url: resolveLink(context)(href), children: asPhrasing(children()) }]
    }
    if (name === 'br') return [{ type: 'break' }]
    if (name === 'strong' || name === 'b' || name === 'em' || name === 'i')
      return [{ type: name === 'strong' || name === 'b' ? 'strong' : 'emphasis', children: asPhrasing(children()) }]
    // Stories and other interactive components have a genuinely interactive HTML counterpart.
    if (/^[A-Z]/.test(name ?? '')) return [paragraph([link('Open interactive example', context.canonical)]), ...children()]
    throw Error('Unsupported MDX element ' + name + ' in ' + context.guide.folder)
  }
  if (node.type === 'paragraph') return asBlocks(children())
  if (node.type === 'link' || node.type === 'image' || node.type === 'definition')
    return [{ ...node, url: resolveLink(context)(node.url), ...(node.children ? { children: children() } : {}) }]
  if (node.children) return [{ ...node, children: ['listItem', 'blockquote'].includes(node.type) ? asBlocks(children()) : children() }]
  return [{ ...node }]
}

const resolveLink = ({ site, canonical }) => value => new URL(value, value.startsWith('#') ? canonical : site.url).href
const attribute = (node, name) => node.attributes?.find(item => item.type === 'mdxJsxAttribute' && item.name === name)
const expression = value => value?.data?.estree?.body?.[0]?.expression
const memberPath = node => node?.type === 'Identifier' ? [node.name]
  : node?.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier'
    ? [...memberPath(node.object), node.property.name] : []

const sourceCode = read => imports => node => {
  const value = attribute(node, 'code')?.value
  if (typeof value === 'string') return value
  const expr = expression(value)
  if (expr?.type === 'Literal' && typeof expr.value === 'string') return expr.value
  if (expr?.type === 'Identifier' && imports.get(expr.name)?.endsWith('?raw'))
    return read(imports.get(expr.name), 'raw')
  if (expr?.type === 'CallExpression' && memberPath(expr.callee).join('.') === 'JSON.stringify'
    && expr.arguments.length === 3 && expr.arguments[1].type === 'Literal' && expr.arguments[1].value === null
    && expr.arguments[2].type === 'Literal' && expr.arguments[2].value === 2) {
    const [identifier, ...parts] = memberPath(expr.arguments[0])
    const specifier = imports.get(identifier)
    if (specifier?.endsWith('/package.json') && parts.join('.') === 'neui.install')
      return read(specifier, 'install')
  }
  throw Error('Unsupported Source expression; provide literal code or an explicit ?raw example import')
}

const sourceReader = appDirectory => guide => (specifier, kind) => {
  if (!specifier.startsWith('.')) throw Error('Source imports must be relative: ' + specifier)
  const path = realpathSync(resolve(appDirectory, 'guides', guide.folder, specifier.replace(/\?raw$/, '')))
  const root = realpathSync(kind === 'raw' ? appDirectory : resolve(appDirectory, '../../packages'))
  const fromRoot = relative(root, path)
  if (isAbsolute(fromRoot) || fromRoot === '..' || fromRoot.startsWith('../') || fromRoot.startsWith('..\\'))
    throw Error('Source import outside its allowed directory: ' + specifier)
  const content = readFileSync(path, 'utf8')
  if (kind === 'raw') return content
  if (basename(path) !== 'package.json') throw Error('Expected installation manifest: ' + specifier)
  const install = JSON.parse(content).neui?.install
  if (!install) throw Error('Missing installation metadata: ' + specifier)
  return JSON.stringify(install, null, 2)
}

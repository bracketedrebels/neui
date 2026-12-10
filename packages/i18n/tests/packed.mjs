import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const archive = resolve(process.argv[2])
const root = mkdtempSync(join(tmpdir(), 'i18n-consumer-'))
const { packages } = JSON.parse(readFileSync(new URL('../../../package-lock.json', import.meta.url)))
const dependencies = Object.fromEntries(['react', 'react-dom', '@types/react', '@types/react-dom', 'react-i18next', 'i18next', 'vite', 'typescript'].map(name =>
  [name, packages['node_modules/' + name].version]))
if (process.argv[3]) dependencies.vite = process.argv[3]
const write = (name, data) => writeFileSync(join(root, name), data)
const run = (bin, ...args) => execFileSync(join(root, 'node_modules/.bin', bin), args, { cwd: root, encoding: 'utf8' })
try {
  mkdirSync(join(root, 'src'))
  write('package.json', JSON.stringify({ type: 'module', private: true, dependencies: { ...dependencies, '@neui-tools/i18n': 'file:' + archive } }))
  execFileSync('npm', ['install', '--no-fund', '--no-audit'], { cwd: root, stdio: 'inherit' })
  write('tsconfig.json', JSON.stringify({ compilerOptions: { plugins: [{ name: '@neui-tools/i18n/tsserver' }], strict: true, skipLibCheck: true, module: 'esnext', moduleResolution: 'bundler', target: 'es2022', jsx: 'react-jsx' }, include: ['src'] }))
  write('src/env.d.ts', "import type {} from '@neui-tools/i18n/globals'")
  write('neui-i18n.json', JSON.stringify({ nsSeparator: '|', scanReactI18next: true }))
  write('src/actions.ts', 'export const label = tr`common|Сохранить`\nexport const message = tr`Ошибка: файл не найден`')
  write('src/view.tsx', `import { useTranslation as useI18n } from 'react-i18next'
import { label } from './actions'
export function View() {
  const { t: translate } = useI18n('common')
  return <button title={translate('Подсказка')}>{translate(label)}</button>
}`)
  write('src/main.tsx', `import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { View } from './view'
export async function render() {
  const i18n = createInstance()
  await i18n.init({ lng: 'en', ns: ['common'], keySeparator: false, nsSeparator: '|', resources: { en: { common: { 'Сохранить': 'Save', 'Подсказка': 'Hint' } } } })
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(View)))
}`)
  write('vite.config.mjs', "import neuiI18n from '@neui-tools/i18n/vite'\nexport default {plugins: [neuiI18n()], esbuild: {jsx: 'automatic'}}")
  write('index.html', '<script type="module" src="/src/client.ts"></script>')
  write('src/client.ts', "import {label} from './actions'\ndocument.title = label")
  run('tsc', '--noEmit')
  assert.match(run('neui-i18n', 'extract'), /Added 3/)
  const common = join(root, 'locales/common.json')
  assert.deepEqual(JSON.parse(readFileSync(common)), { 'Подсказка': 'Подсказка', 'Сохранить': 'Сохранить' })
  assert.deepEqual(JSON.parse(readFileSync(join(root, 'locales/translation.json'))), { 'Ошибка: файл не найден': 'Ошибка: файл не найден' })
  assert.match(run('neui-i18n', 'extract'), /Added 0/)
  run('vite', 'build')
  const assets = join(root, 'dist/assets')
  const client = readFileSync(join(assets, readdirSync(assets).find(name => name.endsWith('.js'))), 'utf8')
  assert.ok(client.includes('common|Сохранить') && !client.includes('tr`'))
  run('vite', 'build', '--ssr', 'src/main.tsx', '--outDir', 'ssr')
  const app = await import(pathToFileURL(join(root, 'ssr/main.js')))
  assert.equal(await app.render(), '<button title="Hint">Save</button>')
  // Exercise tsserver's package discovery, the editor's open buffer, and marker identity.
  write('neui-i18n.json', JSON.stringify({ tag: 'loc' }))
  write('src/alias.d.ts', run('neui-i18n', 'types'))
  const file = join(root, 'src/editor.ts')
  const fileContent = [
    'export const broken = tr`{n, plural, one {#}}`',
    'export const suggestion = loc``',
    'export const aliasError = loc`{unclosed`',
    'function local(tr: typeof String.raw) { return tr`{broken` }',
  ].join('\n')
  write('src/editor.ts', '')
  const requests = [
    ['open', { file, fileContent }],
    ['semanticDiagnosticsSync', { file }],
    ['completionInfo', { file, line: 2, offset: fileContent.split('\n')[1].length, includeCompletionsWithInsertText: true }],
  ].map(([command, args], index) => JSON.stringify({ seq: index + 1, type: 'request', command, arguments: args }))
  const output = execFileSync(process.execPath, ['node_modules/typescript/lib/tsserver.js', '--allowLocalPluginLoads', '--disableAutomaticTypingAcquisition'],
    { cwd: root, encoding: 'utf8', input: requests.join('\n') + '\n', timeout: 30000 })
  const responses = output.split('\n').filter(line => line.startsWith('{')).map(line => JSON.parse(line))
  const diagnostics = responses.find(item => item.command === 'semanticDiagnosticsSync')?.body
  assert.equal(diagnostics?.length, 2, output)
  assert.match(diagnostics[0].text, /other \{/)
  assert.match(diagnostics[1].text, /Invalid ICU MessageFormat/)
  const entries = responses.find(item => item.command === 'completionInfo')?.body?.entries ?? []
  assert.ok(entries.some(item => item.name === 'ICU plural' && item.insertText.includes('other {')), output)
  console.log('Packed i18n consumer passed typecheck, CLI extraction, client build and React SSR.')
} finally { rmSync(root, { recursive: true, force: true }) }

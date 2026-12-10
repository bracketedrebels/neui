// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createServer } from 'vite'
import neuiI18n from '@neui-tools/i18n/vite'
import { readConfig } from '../lib/config.js'
import { extract } from '../lib/extract.js'

vi.setConfig({ testTimeout: 30_000 })

let root
const write = (name, data) => writeFileSync(join(root, name), data)
const read = name => readFileSync(join(root, name), 'utf8')
const config = () => readConfig(root)
beforeEach(() => {
  root = mkdtempSync(join(process.cwd(), 'i18n-test-'))
  mkdirSync(join(root, 'src'))
  write('tsconfig.json', JSON.stringify({ compilerOptions: { module: 'esnext', moduleResolution: 'bundler', types: [], lib: ['ES2022'], skipLibCheck: true } }))
  write('src/env.d.ts', "import type {} from '@neui-tools/i18n/globals'")
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

it('resolves marker declarations and hook bindings, namespaces and existing translations', async () => {
  write('neui-i18n.json', JSON.stringify({ scanReactI18next: true }))
  write('src/view.tsx', "import {useTranslation as useI18n} from 'react-i18next'\n" + [
    'export const a = tr`common:Save`', 'export const b = tr`__proto__`', 'export const c = tr`line\\nnext`',
    'export function view() {', '  const { t: translate } = useI18n(["forms", "common"], {keyPrefix:"buttons"})',
    '  translate("ok", {defaultValue:"OK"})', '  { const translate = String; translate("skip") }',
    '  const [t] = useI18n()', '  t("common:Close")', '  t(a)', '  const hook = useI18n()', '  hook.t("Help", {ns:"help"})', '}',
    'export function local(tr: typeof import("../local").tr) { return tr`shadow` }',
  ].join('\n'))
  write('local.ts', 'export const tr = String.raw')
  write('src/imported.ts', "import {tr} from '../local'; export default tr`imported`")
  mkdirSync(join(root, 'locales'))
  write('locales/common.json', '{"Save":"Сохранить","manual":"Ручной"}')
  expect(await extract(config())).toBe(5)
  expect(JSON.parse(read('locales/forms.json'))).toEqual({ 'buttons.ok': 'OK' })
  expect(JSON.parse(read('locales/help.json'))).toEqual({ Help: 'Help' })
  expect(JSON.parse(read('locales/common.json'))).toEqual({ Save: 'Сохранить', manual: 'Ручной', Close: 'Close' })
  expect(Object.keys(JSON.parse(read('locales/translation.json')))).toEqual(['__proto__', 'line\nnext'])
  write('locales/help.json', '{ "Help": "Help" }')
  expect(await extract(config())).toBe(0)
  expect(read('locales/help.json')).toBe('{ "Help": "Help" }')
})

it('supports a custom declaration, disabled namespace separator and actual dev transforms', async () => {
  write('neui-i18n.json', JSON.stringify({ tag: 'loc', nsSeparator: false, output: 'ru.json' }))
  const declaration = execFileSync(process.execPath, [new URL('../cli.js', import.meta.url).pathname, 'types'], { cwd: root })
  write('src/env.d.ts', declaration)
  write('src/keys.ts', 'export const key = loc`Ошибка: файл не найден`\nexport function local(loc: typeof String.raw) { return loc`keep` }')
  expect(await extract(config())).toBe(1)
  expect(JSON.parse(read('ru.json'))).toEqual({ 'Ошибка: файл не найден': 'Ошибка: файл не найден' })
  const server = await createServer({ root, configFile: false, logLevel: 'silent', plugins: [neuiI18n()], server: { middlewareMode: true }, optimizeDeps: {noDiscovery: true} })
  try {
    const mod = await server.ssrLoadModule('/src/keys.ts')
    expect(mod.key).toBe('Ошибка: файл не найден')
    expect(mod.local(String.raw)).toBe('keep')
  } finally { await server.close() }
})

it('leaves a foreign global alone even when its call signature matches', async () => {
  write('src/env.d.ts', 'declare const tr: (template: TemplateStringsArray) => string')
  write('src/item.ts', 'export const plain = tr`Other`')
  expect(await extract(config())).toBe(0)
})

it('reports dynamic markers and validates every existing catalog before committing writes', async () => {
  write('src/item.ts', 'export const message = tr`Hello ${name}`')
  await expect(extract(config())).rejects.toThrow(/item\.ts:1:.*static marker/)
  write('src/item.ts', 'export const a = tr`a:New`, z = tr`z:New`')
  mkdirSync(join(root, 'locales'))
  write('locales/a.json', '{ "old": "kept" }')
  write('locales/z.json', '[')
  await expect(extract(config())).rejects.toThrow()
  expect(read('locales/a.json')).toBe('{ "old": "kept" }')
})

it('resolves tags against the incoming Vite code after an earlier transform', () => {
  const file = join(root, 'src/item.ts')
  write('src/item.ts', 'export const a = tr`Original`')
  const plugin = neuiI18n()
  plugin.configResolved({ root })
  const changed = 'export const a = tr`Changed`'
  expect(plugin.transform(changed, file).code).toContain('("Changed")')
  expect(plugin.transform('const tr = String.raw; ' + changed, file)).toBeUndefined()
  expect(plugin.transform(changed, file + '?raw')).toBeUndefined()
})

it('keeps ICU choices, escapes, whitespace and argument names in one flat entry', async () => {
  const message = "{role, select, admin {{count, plural, =0 {None} one {# file} other {# files}}} other {'{guest}'}}"
  const ordinal = '{rank, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}'
  write('neui-i18n.json', JSON.stringify({ scanReactI18next: true, nsSeparator: false }))
  const input = [
    "import { useTranslation } from 'react-i18next'",
    'export const key = tr`' + message + '`',
    'export const rank = tr`' + ordinal + '`',
    'export const price = tr`  Total: {cost, number}\\n{day, date, short}  `',
    'export function view(count: number, context: string) {',
    '  const { t } = useTranslation()',
    '  const values = { count, context }',
    `  t(${JSON.stringify(message)}, values)`,
    `  t(${JSON.stringify(message)}, { ...values })`,
    `  return t(${JSON.stringify(message)}, { count, context, defaultValue_one: 'ignored' })`,
    '}',
  ].join('\n')
  write('src/keys.ts', input)
  const expected = [message, ordinal, '  Total: {cost, number}\n{day, date, short}  ']
  expect(await extract(config())).toBe(expected.length)
  expect(JSON.parse(read('locales/translation.json'))).toEqual(Object.fromEntries(expected.map(key => [key, key])))
  const plugin = neuiI18n()
  plugin.configResolved({root})
  const result = plugin.transform(input, join(root, 'src/keys.ts'))
  for (const key of expected) expect(result.code).toContain(JSON.stringify(key))
})

it('rejects invalid ICU in a configured marker before writing, with the same Vite and CLI location', async () => {
  write('neui-i18n.json', JSON.stringify({ tag: 'loc', nsSeparator: false }))
  write('src/env.d.ts', "import type { TranslationMarker } from '@neui-tools/i18n'; declare global { const loc: TranslationMarker }")
  const input = 'export const good = loc`{name}`\nexport const bad = loc`{n, plural, one {#}}`'
  write('src/keys.ts', input)
  mkdirSync(join(root, 'locales'))
  write('locales/translation.json', '{"keep":"translated"}')
  const error = /keys\.ts:2:43: Invalid ICU MessageFormat: Add an other/
  await expect(extract(config())).rejects.toThrow(error)
  const plugin = neuiI18n()
  plugin.configResolved({root})
  expect(() => plugin.transform(input, join(root, 'src/keys.ts'))).toThrow(error)
  expect(read('locales/translation.json')).toBe('{"keep":"translated"}')
})

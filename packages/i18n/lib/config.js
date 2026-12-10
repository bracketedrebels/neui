import { existsSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import ts from 'typescript'

export function readConfig(root, filename) {
  const file = resolve(root, filename ?? 'neui-i18n.json')
  const input = filename !== undefined || existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  const defaults = { tag: 'tr', src: 'src', tsconfig: 'tsconfig.json', output: 'locales/{ns}.json',
    defaultNS: 'translation', nsSeparator: ':', scanReactI18next: false }
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error(`Expected an object in ${file}`)
  for (const [name, value] of Object.entries(input)) {
    if (!Object.hasOwn(defaults, name)) throw new Error(`Unknown option ${name} in ${file}`)
    if (name === 'nsSeparator' && value === false) continue
    if (typeof value !== typeof defaults[name] || value === '') throw new Error(`Invalid ${name} in ${file}`)
  }
  const config = { ...defaults, ...input }
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, config.tag)
  if (scanner.scan() !== ts.SyntaxKind.Identifier || scanner.getTokenValue() !== config.tag ||
    scanner.getTokenText() !== config.tag || ['eval', 'arguments'].includes(config.tag)) {
    throw new Error(`Invalid tag name ${config.tag}`)
  }
  for (const name of ['src', 'tsconfig', 'output']) config[name] = resolve(dirname(file), config[name])
  return config
}

export function isSource(config, file) {
  const path = relative(config.src, file)
  return path !== '..' && !path.startsWith('..' + sep) && !path.split(sep).includes('node_modules') &&
    /\.(?:[cm]?ts|tsx)$/i.test(path) && !/\.d\.[cm]?ts$/i.test(path)
}

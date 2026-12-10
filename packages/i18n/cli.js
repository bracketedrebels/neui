#!/usr/bin/env node
import { readConfig } from './lib/config.js'
import { extract } from './lib/extract.js'

const [command, flag, filename, ...extra] = process.argv.slice(2)
try {
  if (!['extract', 'types'].includes(command) || (flag !== undefined && (flag !== '--config' || !filename)) || extra.length) {
    throw new Error('Usage: neui-i18n <extract|types> [--config neui-i18n.json]')
  }
  const config = readConfig(process.cwd(), filename)
  if (command === 'types') {
    console.log(`import type { TranslationMarker } from '@neui-tools/i18n'\n\ndeclare global {\n  const ${config.tag}: TranslationMarker\n}`)
  } else {
    console.log(`Added ${await extract(config)} translation keys.`)
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}

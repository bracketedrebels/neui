import type { Plugin } from 'vite'
import { convert, extensions } from './convert.js'

/** Imports normalized Draft-07 schemas from .schema.yaml and .schema.yml in Vite. */
export default function schemaImports(): Plugin {
  return {
    name: 'schema-yaml',
    enforce: 'pre',
    transform(source, id) {
      if (!extensions.some(extension => id.endsWith(extension))) return
      const result = convert(source)
      if ('diagnostics' in result) {
        const [first] = result.diagnostics
        this.error(first.messageText, first.start)
      }
      return { code: 'export default ' + result.literal, map: null }
    },
  }
}

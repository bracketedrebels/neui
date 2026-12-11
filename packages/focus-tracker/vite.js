import { normalizeOptions } from './options.js'

const client = 'virtual:neui-focus-tracker/client'

export function neuiFocusTracker(options) {
  const config = normalizeOptions(options)
  return {
    name: 'neui:focus-tracker',
    transformIndexHtml: {
      order: 'pre',
      handler: () => [{ tag: 'script', attrs: { type: 'module' }, children: 'import "' + client + '"', injectTo: 'head-prepend' }],
    },
    resolveId(id) { if (id === client) return '\0' + client },
    load(id) {
      if (id === '\0' + client) return [
        'import { mountFocusTracker } from "@neui-tools/focus-tracker"',
        'const tracker = mountFocusTracker(document, ' + JSON.stringify(config) + ')',
        'if (import.meta.hot) import.meta.hot.dispose(() => tracker.dispose())',
      ].join('\n')
    },
  }
}

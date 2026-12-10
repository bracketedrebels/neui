import { resolve } from 'node:path'
import MagicString from 'magic-string'
import { isSource, readConfig } from './lib/config.js'
import { createProject, visitSource } from './lib/project.js'

export function neuiI18n(configFile) {
  let config, project
  return {
    name: 'neui-i18n', enforce: 'pre',
    configResolved(vite) { config = readConfig(vite.root, configFile) },
    buildStart() { project = undefined },
    watchChange() { project = undefined },
    configureServer(server) {
      const invalidate = () => { project = undefined }
      server.watcher.on('all', invalidate)
      server.httpServer?.once('close', () => server.watcher.off('all', invalidate))
    },
    transform(code, id) {
      const [path, query] = id.split('?')
      if (path.startsWith('\0') || /(?:^|&)(?:raw|url|worker|sharedworker)(?:=|&|$)/.test(query ?? '') || !isSource(config, path)) return
      const file = resolve(path)
      if (!code.includes('`')) return
      project ??= createProject(config)
      let source = project.getSourceFile(file)
      if (!source) throw new Error(`${file} is under src but is missing from ${config.tsconfig}. Use the application's tsconfig.`)
      let active = project
      if (source.text !== code) {
        active = createProject(config, { file, code })
        source = active.getSourceFile(file)
      }
      const edits = new MagicString(code)
      visitSource(source, active.getTypeChecker(), config, (node, key) => {
        edits.overwrite(node.getStart(), node.end, '(' + JSON.stringify(key) + ')')
      })
      if (edits.hasChanged()) return { code: edits.toString(), map: edits.generateMap({ source: path, includeContent: true, hires: true }) }
    },
  }
}
export default neuiI18n

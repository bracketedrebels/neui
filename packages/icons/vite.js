import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { utilities } from './css.js'
import { compile } from './registry.js'

export function neuiIcons(options) {
  const registry = compile(options)
  const css = utilities(registry)
  let files, config
  return {
    name: 'neui:icons',
    enforce: 'pre',
    async configResolved(resolved) {
      config = resolved
      const target = resolve(config.root, options?.cssFile ?? 'neui-icons.generated.css')
      const current = existsSync(target) ? readFileSync(target, 'utf8') : ''
      if (current && !current.startsWith('/* Generated icon utilities. */'))
        throw Error('Refusing to overwrite ' + target)
      if (current !== css) writeFileSync(target, css)
      if (config.build.ssr) return
      files = await bundle(registry.source)
    },
    buildStart() {
      if (config.command === 'build' && files)
        for (const [fileName, source] of files) this.emitFile({ type: 'asset', fileName, source })
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split('?')[0] ?? ''
        if (!path.startsWith(config.base)) return next()
        const source = files?.get(path.slice(config.base.length))
        if (!source) return next()
        res.setHeader('Content-Type', 'text/javascript')
        res.setHeader('Cache-Control', 'no-store')
        res.end(source)
      })
    },
    transformIndexHtml: {
      order: 'post',
      handler(_, ctx) {
        if (!files) return
        const base =
          config.base === './' || !config.base
            ? '../'.repeat(Math.max(0, ctx.path.split('/').filter(Boolean).length - 1)) || './'
            : config.base
        return [{ tag: 'script', attrs: { type: 'module', src: base + folder + 'loader.js' }, injectTo: 'head' }]
      },
    },
  }
}

const folder = 'neui-icons/'
async function bundle(source) {
  const cwd = dirname(fileURLToPath(import.meta.url))
  const result = await build({
    absWorkingDir: cwd,
    entryPoints: { paint: 'worklet.js', fallback: 'fallback.js' },
    outdir: 'out',
    write: false,
    bundle: true,
    format: 'esm',
    target: 'es2022',
    minify: true,
    plugins: [
      {
        name: 'icons-registry',
        setup(api) {
          api.onResolve({ filter: /^registry$/ }, () => ({ path: 'registry', namespace: 'icons' }))
          api.onLoad({ filter: /.*/, namespace: 'icons' }, () => ({ contents: source, loader: 'js' }))
        },
      },
    ],
  })
  const files = new Map([[folder + 'loader.js', readFileSync(resolve(cwd, 'loader.js'), 'utf8')]])
  for (const file of result.outputFiles) files.set(folder + basename(file.path), file.text)
  return files
}

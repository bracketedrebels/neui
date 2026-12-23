import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import postcss from 'postcss'
import { utilities } from './css.js'
import { compile } from './registry.js'

export function neuiIcons(options) {
  let registry, files, config
  function refresh() {
    registry = compile(options, config.root)
    const css = utilities(registry)
    const target = resolve(config.root, options?.cssFile ?? 'neui-icons.generated.css')
    const current = existsSync(target) ? readFileSync(target, 'utf8') : ''
    if (current && !current.startsWith('/* Generated icon utilities. */'))
      throw Error('Refusing to overwrite ' + target)
    if (current !== css) writeFileSync(target, css)
  }
  return {
    name: 'neui:icons',
    enforce: 'pre',
    async configResolved(resolved) {
      config = resolved
      refresh()
      if (config.command === 'serve' && !config.build.ssr) files = await bundle(registry.source)
    },
    buildStart() {
      for (const path of registry.files) this.addWatchFile(path)
    },
    watchChange(id) {
      if (config.command === 'build' && registry.files.includes(id)) refresh()
    },
    async handleHotUpdate({ file, server }) {
      if (!registry.files.includes(file)) return
      refresh()
      files = await bundle(registry.source)
      server.ws.send({ type: 'full-reload' })
      return []
    },
    generateBundle: {
      order: 'post',
      async handler(_, output) {
        if (config.build.ssr) return
        const usage = options?.treeShake === false ? undefined : cssUsage(output)
        for (const [fileName, source] of await bundle(registry.sourceFor(usage))) {
          this.emitFile({ type: 'asset', fileName, source })
        }
      },
    },
    configureServer(server) {
      server.watcher.add(registry.files)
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
        if (config.build.ssr) return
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

// Use Tailwind's emitted declarations, including variants, @apply and @source inline().
// CSS splitting can put a source, a destination and their preset in three different assets.
function cssUsage(output) {
  const icons = new Set(),
    presets = new Set()
  for (const asset of Object.values(output)) {
    if (asset.type !== 'asset' || !asset.fileName.endsWith('.css')) continue
    postcss
      .parse(Buffer.from(asset.source).toString('utf8'), { from: asset.fileName })
      .walkDecls(/^--icon-(from|to|preset)$/, (decl) => {
        const name = decl.value.trim()
        if (/^[a-z][a-z0-9-]*$/.test(name)) (decl.prop === '--icon-preset' ? presets : icons).add(name)
      })
  }
  return { icons, presets }
}

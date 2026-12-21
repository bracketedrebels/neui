import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import postcss from 'postcss'
import { policy } from './src/policy.mjs'
export function extract(css) {
  let opts,
    prefix = ''
  const root = postcss.parse(css)
  root.walkAtRules('import', (r) => {
    if (/^["']tailwindcss["']/.test(r.params)) prefix = r.params.match(/prefix\(([a-z]+)\)/)?.[1] || ''
  })
  root.walkAtRules('plugin', (r) => {
    if (r.params.slice(1, -1) !== '@neui-tools/landscape/tailwind') return
    if (opts) throw Error('Duplicate Landscape plugin')
    opts = {}
    r.walkDecls((d) => {
      opts[d.prop] = d.value.split(',').map((s) => s.trim().replace(/^["']|["']$/g, ''))
    })
  })
  opts ??= {}
  const result = policy(opts)
  return { ...result, marker: prefix ? prefix + ':ls' : 'ls' }
}
export function neuiLandscape({ canvasId = 'neui-landscape', entry, auto = true } = {}) {
  let path
  return {
    name: 'landscape-contract',
    configResolved(c) {
      path = entry && resolve(c.root, entry)
    },
    config() {
      return { optimizeDeps: { exclude: ['@neui-tools/landscape', 'harfbuzzjs'] } }
    },
    transformIndexHtml: {
      order: 'pre',
      handler() {
        if (auto)
          return [
            {
              tag: 'script',
              attrs: { type: 'module' },
              children:
                'import {mountLandscape} from "@neui-tools/landscape";const scene=mountLandscape();if(import.meta.hot)import.meta.hot.dispose(scene.dispose)',
              injectTo: 'head',
            },
          ]
      },
    },
    resolveId(id) {
      if (id === 'virtual:landscape') return '\0' + id
    },
    load(id) {
      if (id !== '\0virtual:landscape') return
      if (path) this.addWatchFile(path)
      const p = extract(path ? readFileSync(path, 'utf8') : '')
      const a = (parseFloat(p.fixed['sun-angle']) * Math.PI) / 180
      return (
        'export const config=' +
        JSON.stringify({ ...p, canvasId }) +
        ';export const wholePath=' +
        ('end-scope' in p.fixed
          ? '()=>' + String(p.fixed['end-scope'] === 'path')
          : "read=>read('end-scope')!=='stroke'") +
        ';export const sunVector=' +
        (Number.isFinite(a)
          ? '()=>' + JSON.stringify([Math.sin(a), -Math.cos(a)])
          : 'deg=>[Math.sin(deg*Math.PI/180),-Math.cos(deg*Math.PI/180)]')
      )
    },
    handleHotUpdate(ctx) {
      if (ctx.file === path) {
        ctx.server.moduleGraph.invalidateAll()
        ctx.server.ws.send({ type: 'full-reload' })
        return []
      }
    },
  }
}

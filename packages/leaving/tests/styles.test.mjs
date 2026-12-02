// @vitest-environment node
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { candidate, leavingStyles } from '../styles.mjs'
import { neuiLeaving } from '../vite.mjs'

let root
beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'neui-styles-')) })
afterEach(async () => { await rm(root, { force: true, recursive: true }) })

it('follows local references and cyclic aliases, respecting descendant and module boundaries', async () => {
  await writeFile(join(root, 'app.css'), `
    @reference "./shared.css";
    @import url(./local.module.css);
    .panel, .notice { @apply row; }
    .cycle { @apply panel; }
    .nested > span { @apply leaving:opacity-0; }
    @utility root-state { &:hover { @variant leaving { opacity: 0; } } }
  `)
  await writeFile(join(root, 'shared.css'), '@import "./app.css"; @utility row { @apply cycle motion-safe:leaving:opacity-0; }')
  await writeFile(join(root, 'local.module.css'), '.scoped { @apply leaving:opacity-0; }')
  const result = await leavingStyles(root, ['app.css'], (spec, file) => resolve(file, '..', spec))
  for (const name of ['panel', 'notice', 'cycle', 'row', 'root-state']) expect(result.aliases.has(name)).toBe(true)
  for (const name of ['nested', 'scoped']) expect(result.aliases.has(name)).toBe(false)
  expect(candidate('md:bg-[url(https://example.org/a)]!')).toEqual({ utility: 'bg-[url(https://example.org/a)]', leaving: false })
})

it('invalidates served JSX only when a CSS edit changes which hosts opt in', async () => {
  const file = join(root, 'app.css'), id = join(root, 'Panel.tsx')
  await writeFile(file, '.panel { @apply block; }')
  const plugin = neuiLeaving({ styles: ['app.css'] })
  plugin.configResolved({ root, createResolver: () => async () => undefined })
  const watch = vi.fn()
  await plugin.buildStart.call({ addWatchFile: watch })
  expect(watch).toHaveBeenCalledWith(file)
  const code = 'const Panel = () => open && <aside className="panel" />'
  expect(await plugin.transform(code, id)).toBeUndefined()
  expect(await plugin.transform(code, id + '?raw')).toBeUndefined()
  const module = { id }
  const server = { watcher: { add: vi.fn() }, ws: { send: vi.fn() },
    moduleGraph: { getModuleById: () => module, invalidateModule: vi.fn() } }
  await plugin.hotUpdate({ file, server })
  expect(server.ws.send).not.toHaveBeenCalled()
  await writeFile(file, '.panel { @apply leaving:opacity-0; }')
  expect(await plugin.hotUpdate({ file, server })).toEqual([])
  expect(server.moduleGraph.invalidateModule).toHaveBeenCalledWith(module)
  expect(server.ws.send).toHaveBeenCalledWith({ type: 'full-reload' })
  expect(plugin.shouldTransformCachedModule({ id })).toBe(true)
  expect((await plugin.transform(code, id)).code).toContain('@neui-tools/leaving/presence')
  expect(plugin.shouldTransformCachedModule({ id })).toBeNull()
})

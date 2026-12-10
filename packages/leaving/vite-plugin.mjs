import { leavingIndex } from './styles.mjs'
import { transformLeaving } from './transform.mjs'

export function createLeavingPlugin(name, { styles } = {}, matchers) {
  const index = leavingIndex(styles)
  return {
    name,
    enforce: 'pre',
    configResolved: config => index.configure(config),
    buildStart() { return index.start(this) },
    shouldTransformCachedModule: ({ id }) => index.stale(id) || null,
    hotUpdate(ctx) { return index.hot(ctx, this.environment) },
    async transform(code, id) {
      if (!/\.[jt]sx$/.test(id) || id.includes('/node_modules/')) return
      return transformLeaving(code, id, await index.aliases(id, this.environment), matchers)
    },
  }
}

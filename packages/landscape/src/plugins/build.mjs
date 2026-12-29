import { URL as FileURL } from 'node:url'

/** Describe an independently importable client module and its native CSS. */
export function definePlugin({ name, runtime, css }) {
  if (!/^[a-z][a-z0-9-]*$/.test(name) || !runtime || !css) throw Error('Invalid Landscape plugin')
  return { name, runtime, css }
}

/** Install a named instance without duplicating property signatures in JS. */
export function gap(name = 'gap') {
  if (!/^[a-z][a-z0-9-]*$/.test(name)) throw Error('Invalid gap name')
  const css = new FileURL('./gap.css', import.meta.url)
  return {
    ...definePlugin({ name: 'ls-' + name, runtime: new FileURL('./gap.js', import.meta.url), css }),
    template: 'ls-gap',
  }
}

/** Enable viewport constraints for marked rectangles. */
export function stickyGeometry() {
  return definePlugin({
    name: 'ls-sticky',
    runtime: new FileURL('./sticky.js', import.meta.url),
    css: new FileURL('./sticky.css', import.meta.url),
  })
}

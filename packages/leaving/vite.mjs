import { createLeavingPlugin } from './vite-plugin.mjs'

/** Apply all built-in patterns in one pass. */
export function neuiLeaving(options) {
  return createLeavingPlugin('neui:leaving', options)
}

export default neuiLeaving

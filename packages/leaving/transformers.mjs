import { patterns } from './transform.mjs'
import { createLeavingPlugin } from './vite-plugin.mjs'

export function logicalAnd(options) {
  return createLeavingPlugin('neui:leaving:logical-and', options, [patterns.logicalAnd])
}

export function ternary(options) {
  return createLeavingPlugin('neui:leaving:ternary', options, [patterns.ternary])
}

export function keyedMap(options) {
  return createLeavingPlugin('neui:leaving:keyed-map', options, [patterns.keyedMap])
}

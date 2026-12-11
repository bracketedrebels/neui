export function normalizeOptions({
  trackerClass = 'neui-focus-tracker',
  trackableClass = 'neui-focus-trackable',
  prefix = '--neui-focus',
} = {}) {
  for (const token of [trackerClass, trackableClass]) {
    if (typeof token !== 'string' || !token || /\s/.test(token)) throw new TypeError('Expected one class name per marker')
  }
  if (typeof prefix !== 'string' || !/^--[a-zA-Z_][\w-]*$/.test(prefix)) throw new TypeError('Expected a CSS property prefix such as --neui-focus')
  return { trackerClass, trackableClass, prefix }
}

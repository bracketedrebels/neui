import plugin from 'tailwindcss/plugin'
import { policy, defaults, token } from './src/policy.mjs'
export default plugin.withOptions((opts = {}) => ({ addUtilities, matchUtilities }) => {
  const { fixed, scales } = policy(opts)
  const u = { '.ls': { '--_ls-marker': '1' }, '.ls-freeze': { '--_ls-freeze': '1' } }
  for (const part of ['top', 'bottom', 'pad']) {
    const key = 'ls-freeze-' + part
    matchUtilities({ [key]: (value) => ({ ['--' + key]: value }) })
  }
  for (const k of Object.keys(defaults)) {
    if (k in fixed) continue
    const prop = '--ls-' + k
    if (scales[k]) for (const v of scales[k]) u['.ls-' + k + '-' + token(v)] = { [prop]: token(v) }
    else if (['source', 'enabled', 'end-scope', 'text-method'].includes(k))
      for (const v of {
        source: ['shape', 'text', 'path'],
        enabled: ['on', 'off'],
        'end-scope': ['path', 'stroke'],
        'text-method': ['surface', 'skeleton'],
      }[k])
        u['.ls-' + k + '-' + v] = { [prop]: v }
    else matchUtilities({ ['ls-' + k]: (v) => ({ [prop]: v }) })
  }
  for (const lamp of ['lamp-1', 'lamp-2']) {
    const at = lamp + '-at'
    const len = lamp + '-len'
    if (at in fixed || len in fixed || scales[at] || scales[len]) continue
    matchUtilities(
      {
        ['ls-' + lamp + '-span']: (value) => {
          const pair = /^(\d*\.?\d+%)\s+(\d*\.?\d+%)$/.exec(value)
          if (!pair) return {}
          return { ['--ls-' + at]: pair[1], ['--ls-' + len]: pair[2] }
        },
      },
      { values: { full: '0% 100%' } },
    )
  }
  addUtilities(u)
})

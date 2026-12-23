import plugin from 'tailwindcss/plugin'

export default plugin.withOptions(({ names = 'gap' } = {}) => ({ addUtilities, matchUtilities }) => {
  for (const name of [names]
    .flat()
    .flatMap((v) => String(v).split(','))
    .map((v) => v.trim())) {
    if (!/^[a-z][a-z0-9-]*$/.test(name)) throw Error('Invalid gap name ' + name)
    const marker = 'ls-' + name
    addUtilities({ ['.' + marker]: { ['--_' + marker]: '1' } })
    for (const prop of ['at', 'len']) {
      const key = marker + '-' + prop
      matchUtilities({ [key]: (value) => ({ ['--' + key]: value }) })
    }
  }
})

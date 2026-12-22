import create, { module as field, pathEq } from './index.js'
// @ts-expect-error Internal types are not public exports.
declare const hiddenSituation: import('./index.js').Situation
// @ts-expect-error Use the factory argument inferred by field.
declare const hiddenRendererFactory: import('./index.js').RendererFactory
// @ts-expect-error Modules are inferred from field calls.
declare const hiddenModule: import('./index.js').Module

const { configure, predicate } = create()({ type: 'number' })
const Form = configure(
  field(predicate(pathEq('')))(
    () =>
      ({ value }) =>
        value.toFixed()
  )
)
type Value = Parameters<typeof Form>[0]['value']
const valid: Value = 42
// @ts-expect-error The public entry point preserves schema inference.
const invalid: Value = '42'
void [valid, invalid]

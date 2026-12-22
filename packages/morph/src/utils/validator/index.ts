import { Ajv } from 'ajv'

import type { Validator } from '../../core/types.js'

/** Создаёт валидатор Ajv, переводящий ошибки в пути значений формы. */
export function standardValidator(): Validator {
  const ajv = new Ajv({ strict: false, allErrors: true, addUsedSchema: false })
  return schema => {
    const check = ajv.compile(schema as boolean | Record<string, unknown>)
    return value =>
      check(value)
        ? []
        : (check.errors ?? []).map(({ instancePath, keyword, params, message }) => {
            const path = instancePath
              .split('/')
              .slice(1)
              .map(part => part.replace(/~1/g, '/').replace(/~0/g, '~'))
            return [keyword === 'required' ? [...path, params.missingProperty] : path, message ?? keyword]
          })
  }
}

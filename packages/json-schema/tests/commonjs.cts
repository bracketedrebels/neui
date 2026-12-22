import type { Draft7Schema, Satisfies } from '@neui-tools/json-schema'

const schema = { type: 'string' } as const satisfies Draft7Schema
const value: Satisfies<typeof schema> = 'CommonJS consumer'
// @ts-expect-error The same declaration is available from CommonJS.
const invalid: Satisfies<typeof schema> = 1

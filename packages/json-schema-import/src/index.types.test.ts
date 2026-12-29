import { checkSchema, prepare } from './index.js'
import type { SchemaIssue } from './index.js'
import type { Draft7Schema } from '@neui-tools/json-schema'

declare const input: unknown
const issues: readonly SchemaIssue[] = checkSchema(input)
const result = prepare(input)
if ('schema' in result) {
  const schema: Draft7Schema = result.schema
  const empty: readonly [] = result.issues
}
// @ts-expect-error A failed preparation has no schema.
result.schema

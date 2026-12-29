import schema from './example.schema.yaml'
import alternate from './example.schema.yml'
import type { Satisfies } from '@neui-tools/json-schema'

const same: typeof schema = alternate
const status: readonly ['draft', 'published'] = schema.properties.status.enum
const order: Satisfies<typeof schema> = { status: 'draft' }
// @ts-expect-error The normalized enum excludes deleted.
const invalid: Satisfies<typeof schema> = { status: 'deleted' }
// @ts-expect-error The schema requires a status.
const missing: Satisfies<typeof schema> = {}

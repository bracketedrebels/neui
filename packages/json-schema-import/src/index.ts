import { Ajv } from 'ajv'
import { everything, normalize } from '@neui-tools/json-schema'
import type { Draft7Schema, GeneralDraft7Schema } from '@neui-tools/json-schema'
import { inspect } from './inspect.js'

/** A schema problem located by a JSON Pointer, with an empty pointer for the root. */
export type SchemaIssue = { readonly path: string; readonly message: string }

/** Checks a Draft-07 document and its normalized alternatives without compiling a form. */
export function checkSchema(input: unknown): readonly SchemaIssue[] {
  return prepare(input).issues
}

/** Checks and normalizes a JSON-compatible Draft-07 document for static import. */
export function prepare(input: unknown): Preparation {
  const ajv = validator()
  if (typeof input !== 'boolean' && (typeof input !== 'object' || input === null || Array.isArray(input))) {
    return { issues: [{ path: '', message: 'Expected a schema object or boolean' }] }
  }
  try {
    if (!ajv.validateSchema(input)) {
      return { issues: (ajv.errors ?? []).map(error => ({
        path: error.instancePath,
        message: error.message ?? 'Invalid Draft-07 schema',
      })) }
    }
    // The Draft-07 meta-schema establishes the input shape before discrimination.
    const source = input as GeneralDraft7Schema
    const issues = inspect(source)
    if (issues.length) return { issues }
    ajv.compile(source)
    const schema = pipeline(source)
    const problems = inspect(schema, source)
    if (problems.length) return { issues: problems }
    // A moved pointer must still resolve in the emitted document.
    validator().compile(schema)
    return { schema, issues: [] }
  } catch (error) {
    return { issues: [{ path: '', message: error instanceof Error ? error.message : String(error) }] }
  }
}

type Preparation = { schema: Draft7Schema; issues: readonly [] } | { issues: readonly SchemaIssue[] }

const pipeline = normalize(everything)

function validator() {
  const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: false, ownProperties: true })
  const draft = ajv.getSchema('http://json-schema.org/draft-07/schema')
  if (draft && typeof draft.schema === 'object') ajv.addMetaSchema(draft.schema, 'https://json-schema.org/draft-07/schema')
  return ajv
}

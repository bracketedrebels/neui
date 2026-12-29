import assert from 'node:assert/strict'
import { build } from 'vite'
import schemaImports from '@neui-tools/json-schema-import/vite'

const bundle = input => build({
  configFile: false, logLevel: 'silent', plugins: [schemaImports()],
  build: { write: false, minify: false, rollupOptions: { input, preserveEntrySignatures: 'strict' } },
})
if (process.argv[2] === 'invalid') {
  await assert.rejects(bundle('example.schema.yaml'), error => {
    assert.match(error.message, /Empty number range/)
    assert.equal(error.loc.line, 4)
    assert.equal(error.loc.column, 9)
    return true
  })
} else {
  for (const input of ['example.schema.yaml', 'example.schema.yml']) {
    const { output } = await bundle(input)
    const { default: schema } = await import('data:text/javascript,' + encodeURIComponent(output[0].code))
    assert.deepEqual(schema, {
      type: 'object', required: ['status'], properties: { status: { enum: ['draft', 'published'] } },
    })
  }
}

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkSchema, prepare } from '../dist/index.js'
import { convert } from '../dist/convert.js'
import schemaImports from '../dist/vite.js'

test('normalizes type-specific constraints and preserves local pointers', () => {
  const input = {
    type: 'object',
    properties: { amount: { $ref: '#/definitions/a~1b' } },
    definitions: { 'a/b': { type: 'number', minimum: 0, minLength: 5 } },
  }
  const result = prepare(input)
  assert.deepEqual(result.issues, [])
  assert.deepEqual(result.schema.definitions['a/b'], { type: 'number', minimum: 0 })
  assert.equal(result.schema.properties.amount.$ref, '#/definitions/a~1b')
  assert.equal(input.definitions['a/b'].minLength, 5)
})

test('reports invalid keywords, unsupported drafts and unresolved or external references', () => {
  for (const input of [
    null, [], { type: 'date' }, { required: ['x', 'x'] }, { minLength: -1 },
    { $schema: 'https://json-schema.org/draft/2020-12/schema' },
    { $ref: './other.yaml' }, { $ref: '#/definitions/missing' }, { $ref: '#/type', type: 'number' },
    { properties: { 'a/b': { $ref: 'https://example.test/other' } } },
  ]) assert.ok(checkSchema(input).length)
  assert.equal(checkSchema({ properties: { 'a/b': { $ref: 'missing' } } })[0].path, '/properties/a~1b/$ref')
  assert.deepEqual(checkSchema({ $schema: 'https://json-schema.org/draft-07/schema#', type: 'string' }), [])
})

test('distinguishes impossible roots and choices from conditional or optional constraints', () => {
  for (const input of [
    false, { type: 'number', minimum: 8, maximum: 7 }, { type: 'number', exclusiveMinimum: 1, maximum: 1 },
    { type: 'integer', minimum: 0.1, maximum: 0.9 }, { type: 'string', minLength: 2, maxLength: 1 },
    { type: 'array', minItems: 2, maxItems: 1 }, { type: 'object', required: ['x'], properties: { x: false } },
    { type: 'object', required: ['x'], additionalProperties: false }, { const: 1, enum: [2, 3] },
    { type: 'number', minimum: 8, enum: [2, 3] }, { type: 'number', const: 'text' },
    { allOf: [{ type: 'number', minimum: 8 }, { type: 'number', maximum: 7 }] },
    { oneOf: [{ type: 'string' }, { type: 'integer', minimum: 9, maximum: 8 }] },
    { type: 'object', properties: { x: { anyOf: [{ const: 1 }, { type: 'string', maxLength: 0, minLength: 1 }] } } },
  ]) assert.ok(checkSchema(input).length, JSON.stringify(input))
  for (const input of [
    true, { not: false }, { minimum: 8, maximum: 7 }, { type: 'object', properties: { x: false } },
    { type: 'array', items: false }, { type: 'number', minimum: 0, minLength: 5 },
    { type: 'object', properties: { x: { minimum: 8, maximum: 7 } } },
    { type: 'object', properties: { next: { $ref: '#' } } },
    { if: { const: 1 }, then: false }, { type: 'string', minLength: 1, const: '🙂' },
  ]) assert.deepEqual(checkSchema(input), [], JSON.stringify(input))
})

test('rejects duplicate keys, non-JSON values and multiple YAML documents', () => {
  for (const source of ['type: string\ntype: number', 'const: .inf', 'const: .nan', '1: true',
    'type: [', '---\ntrue\n---\nfalse', 'const: &loop [*loop]', 'const: !!binary YQ==']) {
    assert.ok(convert(source).diagnostics?.length, source)
  }
})

test('Vite handles only schema suffixes and reports the same UTF-16 position as the mapper', () => {
  const transform = schemaImports().transform
  for (const id of ['config.yaml', 'config.yml', 'a.schema.yaml?raw', 'schema.json']) {
    assert.equal(transform('invalid: [', id), undefined)
  }
  const source = 'title: 🙂\ntype: number\nminimum: 8\nmaximum: 7'
  const [problem] = convert(source).diagnostics
  assert.equal(problem.start, source.lastIndexOf('7'))
  const context = { error(message, offset) { throw Error(message + ' at ' + offset) } }
  assert.throws(() => transform.call(context, source, 'a.schema.yml'), {
    message: problem.messageText + ' at ' + problem.start,
  })
  for (const id of ['a.schema.yaml', 'a.schema.yml']) {
    const yaml = 'oneOf: [{const: red}, {const: blue}]'
    assert.equal(transform(yaml, id).code, 'export default {"enum":["red","blue"]}')
  }
})

import Ajv from 'ajv'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hoist, normalize, traversal } from '@neui-tools/json-schema'

test('define checks candidates and preserves valid falsy values', () => {
  const { define } = traversal((schema) => (value) => (schema === false || value !== 0 ? ['rejected'] : []))
  assert.equal(define({ default: 10, enum: [1, 0] }), 0)
  assert.equal(define(false), undefined)
  assert.equal(traversal(() => () => []).define(true), null)
})

test('resolve selects branches per value and reuses the resolved model', () => {
  const { resolve } = traversal(
    ({ type }) =>
      (value) =>
        typeof value === type ? [] : [{ type }]
  )
  const select = resolve({ oneOf: [{ type: 'string' }, { type: 'number' }] })
  const first = select(1)
  assert.deepEqual(first.branches, ['oneOf:1'])
  assert.equal(first.model.type, 'number')
  assert.equal(select(2).model, first.model)
  assert.deepEqual(select('x').branches, ['oneOf:0'])
  assert.throws(() => select(null), /oneOf/)
})

test('traversal requires a validator', () => {
  assert.throws(() => traversal(), TypeError)
})

test('debranch groups decisions by data path and keeps resolve shallow', () => {
  const { resolve, debranch } = traversal(checkType)
  const item = { oneOf: [{ type: 'string' }, { type: 'number' }] }
  const schema = {
    type: 'object',
    properties: {
      'a.b': { type: 'array', items: item },
      flag: { if: { type: 'boolean' }, then: { anyOf: [{ type: 'boolean' }] }, else: { type: 'number' } },
    },
  }
  const data = { 'a.b': [1, 'two'], flag: true }
  assert.equal(resolve(schema)(data).model, schema)
  const project = debranch(schema)
  const first = project(data)
  assert.deepEqual(first.branches, [
    { path: ['a.b', 0], decisions: ['oneOf:1'] },
    { path: ['a.b', 1], decisions: ['oneOf:0'] },
    { path: ['flag'], decisions: ['then', 'anyOf:0'] },
  ])
  assert.deepEqual(first.model.properties['a.b'].items, [{ type: 'number' }, { type: 'string' }])
  assert.deepEqual(first.model.properties.flag, { type: 'boolean' })
  const next = project({ 'a.b': ['first'], flag: 1 })
  assert.deepEqual(next.branches, [
    { path: ['a.b', 0], decisions: ['oneOf:0'] },
    { path: ['flag'], decisions: ['else'] },
  ])
  assert.equal(next.model.properties['a.b'].items[0], first.model.properties['a.b'].items[1])
  assert.equal(schema.properties['a.b'].items, item)
  assert.throws(() => project({ 'a.b': [null] }), /oneOf/)
})

test('debranch preserves static paths and excludes absent dynamic data', () => {
  const { debranch } = traversal(checkType)
  const stable = { type: 'array', items: { type: 'string' } }
  const plain = { type: 'object', properties: { stable, disabled: false } }
  assert.equal(debranch(plain)({ stable: [] }).model, plain)
  const choice = { oneOf: [{ type: 'string' }, { type: 'number' }] }
  const schema = Object.freeze({
    type: 'object',
    properties: Object.freeze({ stable, optional: choice, empty: { type: 'array', items: choice } }),
  })
  const { model, branches } = debranch(schema)({ stable: [], empty: [] })
  assert.equal(model.properties.stable, stable)
  assert.equal(Object.hasOwn(model.properties, 'optional'), false)
  assert.equal(model.properties.empty.items, false)
  assert.deepEqual(branches, [])
  assert.equal(debranch(true)(null).model, true)
})

test('debranch resolves root composition, tuple positions and additional items', () => {
  const { debranch } = traversal(checkType)
  const choice = { anyOf: [{ type: 'string' }, { type: 'number' }] }
  const root = debranch({ allOf: [choice, { minimum: 1 }] })(2)
  assert.deepEqual(root.branches, [{ path: [], decisions: ['anyOf:1'] }])
  assert.deepEqual(root.model, { type: 'number', minimum: 1 })
  const first = { type: 'boolean' }
  const tuple = { type: 'array', items: [first, choice], additionalItems: choice }
  const result = debranch(tuple)([false, 'a', 1])
  assert.equal(result.model.items[0], first)
  assert.deepEqual(result.model.items, [first, { type: 'string' }, { type: 'number' }])
  assert.equal(result.model.additionalItems, false)
  assert.deepEqual(result.branches.map(({ path }) => path), [[1], [2]])
})

function checkType({ type }) {
  return value => typeof value === type ? [] : ['type']
}

test('debranch descends into a selected branch and distinguishes string keys from offsets', () => {
  const { debranch } = traversal(checkType)
  const schema = {
    oneOf: [
      { type: 'number' },
      { type: 'object', properties: { '0': { oneOf: [{ type: 'string' }, { type: 'boolean' }] } } },
    ],
  }
  const project = debranch(schema)
  const result = project({ '0': false })
  assert.deepEqual(result.branches, [
    { path: [], decisions: ['oneOf:1'] },
    { path: ['0'], decisions: ['oneOf:1'] },
  ])
  assert.deepEqual(result.model.properties['0'], { type: 'boolean' })
  assert.deepEqual(project(0).branches, [{ path: [], decisions: ['oneOf:0'] }])
})

const ajv = new Ajv({ strict: false })
const operations = traversal(schema => {
  const accepts = ajv.compile(schema)
  return value => accepts(value) ? [] : accepts.errors
})

test('redefine repairs the selected branch and only replaces changed ancestors', () => {
  const target = {
    oneOf: ['zone', 'ip'].map(kind => ({
      type: 'object',
      properties: {
        kind: { const: kind },
        value: kind === 'ip' ? { type: 'string', pattern: ':', default: '::1' } : { type: 'string' },
        shared: { type: 'object' },
        count: { type: 'integer', minimum: 7 },
      },
      required: ['kind', 'value', 'count'],
      additionalProperties: false,
    })),
  }
  const schema = { type: 'object', properties: { targets: { type: 'array', items: target } } }
  const stable = Object.freeze({ kind: 'zone', value: 'public', count: 8 })
  const shared = Object.freeze({ name: 'keep' })
  const edit = Object.freeze({ kind: 'ip', value: 'public', shared, stale: true })
  const input = Object.freeze({ targets: Object.freeze([stable, edit]) })
  const run = operations.redefine(schema)
  const { value, model, branches } = run(input)
  assert.deepEqual(value.targets[1], { kind: 'ip', value: '::1', shared, count: 7 })
  assert.equal(value.targets[0], stable)
  assert.equal(value.targets[1].shared, shared)
  assert.equal(run(value).value, value)
  assert.deepEqual({ model, branches }, operations.debranch(schema)(value))
  assert.deepEqual(branches[1], { path: ['targets', 1], decisions: ['oneOf:1'] })
})

test('redefine keeps falsy discriminators and rejects unknown, ambiguous or impossible edits', () => {
  const variant = (tag, data) => ({
    type: 'object', required: ['tag', 'data'], properties: { tag: { const: tag }, data },
  })
  const a = variant(false, { const: null })
  const b = variant(0, { const: false })
  const c = variant('', { type: 'string', pattern: '^missing$' })
  const run = operations.redefine({ oneOf: [a, b, c] })
  assert.deepEqual(run({ tag: 0 }).value, { tag: 0, data: false })
  assert.deepEqual(run({ tag: false }).value, { tag: false, data: null })
  for (const edit of [{}, { tag: 'unknown' }, { tag: '' }]) assert.equal(run(edit), undefined)
  assert.equal(operations.redefine({ oneOf: [a, a] })({ tag: false }), undefined)
  assert.equal(operations.redefine({ oneOf: [{ const: 1 }, { const: 1 }] })(1), undefined)
  assert.equal(operations.redefine(false)(null), undefined)
  assert.equal(operations.redefine({ type: 'number', minimum: 1 })(0).value, 1)
  assert.equal(operations.redefine({ default: null })(undefined).value, null)
})

test('redefine handles conditionals, tuples and final validation, and propagates validator errors', () => {
  const schema = {
    type: 'object',
    if: { properties: { enabled: { const: true } } },
    then: { required: ['list'], properties: { list: {
      type: 'array', minItems: 2, items: [{ type: 'number' }, { const: false }],
    } } },
  }
  const result = operations.redefine(schema)({ enabled: true, list: [12] })
  assert.deepEqual(result.value, { enabled: true, list: [12, false] })
  assert.deepEqual(result.branches, [{ path: [], decisions: ['then'] }])
  assert.equal(operations.redefine({ type: 'array', uniqueItems: true })([1, 1]), undefined)
  const broken = traversal(() => () => { throw new Error('validator failed') })
  assert.throws(() => broken.redefine(true)(1), /validator failed/)
})

test('hoist preserves primitive tags, metadata and original constraints without rewriting the schema', () => {
  const values = [false, 0, '0', null, '']
  const schema = {
    type: 'object',
    title: 'Delivery',
    description: 'Choose a destination',
    properties: { mode: { title: 'Mode', enum: [...values, 'other'] } },
    required: ['mode'],
    oneOf: values.map((value, index) => ({
      type: 'object',
      title: 'Option ' + index,
      properties: { fixed: { const: 'same' }, mode: { const: value } },
      required: ['fixed'],
    })),
  }
  const original = structuredClone(schema)
  const lookup = hoist({ type: 'array', items: [schema], additionalItems: schema })
  const tag = lookup(schema)
  assert.equal(tag.key, 'mode')
  assert.deepEqual(tag.field, { title: 'Mode', description: schema.description, enum: values })
  assert.equal(lookup(schema), tag)
  assert.notEqual(hoist()(schema), tag)
  for (const [index, value] of values.entries()) {
    const target = tag.targets.get(value)
    assert.equal(target.oneOf.length, 1)
    assert.equal(target.oneOf[0], schema.oneOf[index])
    assert.equal(target.properties, schema.properties)
    assert.equal(tag.titles.get(value), 'Option ' + index)
    const accepts = ajv.compile(target)
    assert.equal(accepts({ mode: value, fixed: 'same' }), true)
    assert.equal(accepts({ mode: values[(index + 1) % values.length], fixed: 'same' }), false)
    assert.equal(accepts({ mode: value }), false)
  }
  assert.deepEqual(schema, original)
})

test('hoist rejects ambiguous, optional, read-only and incompatible properties', () => {
  const lookup = hoist()
  const variant = (value) => ({
    type: 'object', required: ['mode'], properties: { mode: { const: value } },
  })
  const a = variant('a')
  const b = variant('b')
  const closed = mode => ({ type: 'object', properties: { mode }, oneOf: [a, b] })
  for (const schema of [
    false, true, {}, { anyOf: [a, b] }, { oneOf: [a] }, { oneOf: [a, a] },
    { oneOf: [true, b] }, { oneOf: [a, false] }, { oneOf: [a, variant({})] },
    { oneOf: [a, { ...b, required: [] }] },
    { oneOf: [a, { ...b, properties: { mode: { const: 'b', readOnly: true } } }] },
    closed(false), closed({ const: 'a' }), closed({ readOnly: true }), closed({ enum: ['a'] }),
  ]) assert.equal(lookup(schema), undefined)
  const lazy = lookup({ oneOf: [a, b] })
  assert.deepEqual(lazy.field, { enum: ['a', 'b'] })
  assert.equal(lazy.titles.size, 0)
})

test('normalize preserves the accepted JSON values when type is absent or incompatible', () => {
  const values = [null, true, false, -1, 0, 0.5, 1, '', 'abc', [], [1], [1, 2], {}, { id: 1 }]
  const schemas = [
    true, false, {},
    { minimum: 0 }, { minLength: 2, minItems: 1, required: ['id'] },
    { type: 'integer', minimum: 0 },
    { type: 'string', minimum: 0, minLength: 2 },
    { type: ['null', 'integer'], properties: { id: false }, minLength: 2, minimum: 0 },
    { not: { maxLength: 0 } },
    { if: { minimum: 0 }, then: { minLength: 2 }, else: { maximum: -1 } },
    { oneOf: [{ minimum: 0 }, { type: 'string' }] },
    { anyOf: [{ required: ['id'] }, { minItems: 1 }] },
  ]
  for (const schema of schemas) {
    const result = normalize(schema)
    const original = ajv.compile(schema)
    const converted = ajv.compile(result)
    for (const value of values) {
      assert.equal(converted(value), original(value), JSON.stringify({ schema, value }))
    }
    assert.deepEqual(normalize(result), result)
  }
  assert.deepEqual(normalize({ enum: [] }), { allOf: [false] })
  assert.deepEqual(normalize({ minimum: 0 }), {
    oneOf: [
      { type: 'null' }, { type: 'boolean' }, { type: 'number', minimum: 0 },
      { type: 'string' }, { type: 'array' }, { type: 'object' },
    ],
  })
  assert.deepEqual(normalize({ type: 'integer', minimum: 0 }), { type: 'integer', minimum: 0 })
})

test('normalize visits only schema positions and preserves data, dependency lists and boolean children', () => {
  const payload = { minimum: 0, properties: { key: false } }
  const schema = {
    default: payload, examples: [payload], const: payload, enum: [payload], extension: payload,
    definitions: { name: { minLength: 1 } },
    properties: { id: { minimum: 1 } },
    patternProperties: { '^x': { maxItems: 2 } },
    dependencies: { id: ['name'], name: { required: ['id'] } },
    propertyNames: { pattern: '^x' }, additionalProperties: false,
    items: [{ minLength: 1 }, false], additionalItems: { minimum: 0 },
    contains: { minProperties: 1 },
    allOf: [{ minimum: 0 }], anyOf: [{ minItems: 0 }], oneOf: [{ maxLength: 2 }],
    if: { minimum: 0 }, then: { maxLength: 2 }, else: { minItems: 1 }, not: { required: ['x'] },
  }
  const before = structuredClone(schema)
  const result = normalize(schema)
  assert.deepEqual(schema, before)
  for (const key of ['default', 'examples', 'const', 'enum', 'extension']) {
    assert.equal(result[key], schema[key])
  }
  const array = result.allOf.at(-1).oneOf.find(branch => branch.type === 'array')
  const object = result.allOf.at(-1).oneOf.find(branch => branch.type === 'object')
  assert.deepEqual(object.dependencies.id, ['name'])
  assert.equal(array.items[1], false)
  assert.equal(object.additionalProperties, false)
  for (const child of [
    result.definitions.name, object.properties.id, object.patternProperties['^x'], object.dependencies.name,
    object.propertyNames, array.items[0], array.additionalItems, array.contains,
    result.allOf[0], result.anyOf[0], result.oneOf[0], result.if, result.then, result.else, result.not,
  ]) assert.equal(child.oneOf.length, 6)
  assert.deepEqual(normalize({ type: 'array', items: { minimum: 0 } }).items, normalize({ minimum: 0 }))
})

test('normalize retains pointers into inactive keywords and existing allOf positions', () => {
  const schema = {
    definitions: {
      parent: {
        type: 'string',
        properties: { id: { type: 'integer', minimum: 1 } },
        allOf: [{ minLength: 2 }],
      },
    },
    type: 'object',
    properties: {
      id: { $ref: '#/definitions/parent/properties/id' },
      label: { $ref: '#/definitions/parent/allOf/0' },
      text: { $ref: '#/definitions/parent' },
    },
  }
  const result = normalize(schema)
  const original = ajv.compile(schema)
  const converted = ajv.compile(result)
  for (const value of [{ id: 1, label: 'ok', text: 'ok' }, { id: 0 }, { label: 'a' }, { text: {} }]) {
    assert.equal(converted(value), original(value))
  }
  assert.equal(result.properties.text.$ref, schema.properties.text.$ref)
  assert.equal(result.properties.label.$ref, schema.properties.label.$ref)
  assert.equal(result.definitions.parent.properties, undefined)
  assert.deepEqual(result.definitions.parent.definitions['properties/id'], { type: 'integer', minimum: 1 })
})

test('normalize isolates applicable constraints and exposes the active branch to traversal', () => {
  const input = { type: ['number', 'string'], minimum: 0, minLength: 5, title: 'Value' }
  const schema = normalize(input)
  assert.deepEqual(schema, {
    title: 'Value',
    oneOf: [{ type: 'number', minimum: 0 }, { type: 'string', minLength: 5 }],
  })
  const select = operations.resolve(schema)
  assert.deepEqual(select(0).model, { title: 'Value', type: 'number', minimum: 0 })
  assert.deepEqual(select('draft').model, { title: 'Value', type: 'string', minLength: 5 })
  assert.deepEqual(normalize({ ...input, type: 'number' }), { title: 'Value', type: 'number', minimum: 0 })
  assert.deepEqual(normalize({ type: ['integer', 'number', 'null'], minimum: 1 }), {
    oneOf: [{ type: 'number', minimum: 1 }, { type: 'null' }],
  })
})

test('normalize rewrites moved targets within their resource and preserves external references', () => {
  const input = {
    $id: 'https://example.test/root',
    type: ['object', 'null'],
    properties: {
      'a/b': { type: ['string', 'array'], items: { type: 'number', minimum: 0 } },
      count: { $ref: '#/properties/a~1b/items' },
      other: { $ref: 'external.json#/properties/a~1b/items' },
      nested: {
        $id: 'child',
        type: ['object', 'string'],
        properties: { value: { type: 'integer' }, copy: { $ref: '#/properties/value' } },
      },
    },
  }
  const result = normalize(input)
  const { count, other, nested } = result.oneOf[0].properties
  assert.equal(count.$ref, '#/oneOf/0/properties/a~1b/oneOf/1/items')
  assert.equal(other.$ref, input.properties.other.$ref)
  assert.equal(nested.oneOf[0].properties.copy.$ref, '#/oneOf/0/properties/value')
  assert.deepEqual(normalize(result), result)
})

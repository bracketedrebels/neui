const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createElement } = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const { traversal } = require('@neui-tools/json-schema')
const { default: createForm, module: field, pathEq, validate, fabricate } = require('../../dist/index.js')

const model = {
  type: 'object',
  properties: { age: { oneOf: [{ type: 'number' }, { type: 'string' }] } },
  required: ['age'],
}
const value = { age: 42 }
const render = Form => renderToStaticMarkup(createElement(Form, { value, onChange: assert.fail }))
const child =
  ({ Restart }) =>
  parent =>
    createElement(Restart, {
      ...parent,
      key: 'react-age',
      model: parent.model.properties.age,
      path: ['age'],
      value: parent.value.age,
      errors: parent.errors,
      onChange: parent.onChange,
    })

test('an empty chain renders nothing', () => {
  assert.equal(render(createForm()(model).configure()), '')
})

test('fallback module renders Restart and the caller wraps Form', () => {
  const { configure } = createForm()(model)
  const Form = configure(
    field(pathEq('age'))(() => props => [props.pathKey, ', ', props.model.oneOf[0].type]),
    field(() => true)(child)
  )
  assert.equal(render(Form), 'age, number')
  const Section = props => createElement('section', null, createElement(Form, props))
  assert.equal(render(Section), '<section>age, number</section>')
})

test('only the situation and onChange reach a renderer', () => {
  const Form = createForm()(model).configure(
    field(pathEq(''))(({ Next, Restart }) => props => {
      assert.equal(typeof Next, 'function')
      assert.equal(typeof Restart, 'function')
      assert.deepEqual(Object.keys(props).sort(), [
        'errors',
        'model',
        'onChange',
        'path',
        'pathKey',
        'rootModel',
        'rootValue',
        'value',
      ])
      return createElement(Next, props)
    })
  )
  assert.equal(render(Form), '')
})

test('Next replaces the context, recalculates pathKey and skips earlier modules', () => {
  const Form = createForm()(model).configure(
    field(pathEq('other'))(() => () => 'restarted'),
    field(pathEq(''))(
      ({ Next }) =>
        props =>
          createElement(Next, { ...props, model: { type: 'string' }, path: ['other'], value: 'changed' })
    ),
    field(pathEq('other'))(() => ({ value, model }) => [model.type, value])
  )
  assert.equal(render(Form), 'stringchanged')
})

test('without branching the renderer receives the original alternatives', () => {
  const Form = createForm()(model).configure(
    field(pathEq(''))(child),
    field(pathEq('age'))(
      () =>
        ({ model }) =>
          String(model.oneOf.length)
    )
  )
  assert.equal(render(Form), '2')
})

test('binding prepares the root validator and assembles factories once per configuration', () => {
  const calls = []
  const builder = createForm(
    validate(schema => {
      calls.push(schema)
      return () => []
    })
  )(model)
  const count = calls.length
  assert.ok(calls.includes(model))
  const mounts = []
  const fallback = field(() => true)(() => {
    mounts.push(true)
    return () => null
  })
  const first = builder.configure()
  const second = builder.configure(fallback)
  assert.deepEqual(Object.keys(builder).sort(), ['configure', 'predicate', 'validate'])
  assert.equal(typeof first, 'function')
  assert.equal(count, 1)
  assert.equal(calls.length, count)
  assert.equal(mounts.length, 1)
  render(second)
  render(second)
  assert.equal(mounts.length, 1)
  assert.equal(calls.length, count)
})

test('binding does not require an initial value', () => {
  const { configure, validate } = createForm()(false)
  assert.equal(typeof configure(), 'function')
  assert.equal(traversal(validate).define(false), undefined)
})

test('root changes preserve unchanged subtrees', () => {
  const old = { a: { x: 1 }, b: 0 }
  const changes = []
  const Form = createForm()(true).configure(
    field(() => true)(() => ({ onChange }) => {
      onChange({ _tag: 'Right', right: { a: { x: 1 }, b: 0 } })
      onChange({ _tag: 'Right', right: { a: { x: 1 }, b: 1 } })
      return null
    })
  )
  renderToStaticMarkup(createElement(Form, { value: old, onChange: change => changes.push(change) }))
  assert.equal(changes[0].right, old)
  assert.notEqual(changes[1].right, old)
  assert.equal(changes[1].right.a, old.a)
})

test('a shared module uses the fabrication settings of each form', () => {
  const shared = field(() => true)(() => () => 'value')
  const build = prefix =>
    createForm(
      fabricate((factory, controls) => {
        const Render = factory(controls)
        return props => [prefix, createElement(Render, props)]
      })
    )(model).configure(shared)
  const First = build('first:')
  const Second = build('second:')
  assert.equal(render(Second), 'second:value')
  assert.equal(render(First), 'first:value')
})

test('Restart prepares a child validator once before changes', () => {
  const age = { type: 'number' }
  const checks = []
  const changes = []
  const Form = createForm(
    validate(schema => {
      if (schema === age) checks.push(schema)
      return () => []
    })
  )({ type: 'object', properties: { age } }).configure(
    field(pathEq(''))(child),
    field(pathEq('age'))(() => ({ onChange }) => {
      assert.equal(checks.length, 1)
      onChange({ _tag: 'Right', right: 43 })
      onChange({ _tag: 'Right', right: 44 })
      return null
    })
  )
  checks.length = 0
  renderToStaticMarkup(createElement(Form, { value, onChange: change => changes.push(change) }))
  assert.equal(checks.length, 1)
  assert.deepEqual(
    changes.map(({ right }) => right),
    [43, 44]
  )
})

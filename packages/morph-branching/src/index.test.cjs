const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createElement } = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const { traversal } = require('@neui-tools/json-schema')
const { default: createForm, module: field, pathEq } = require('@neui-tools/morph')
const { branching, drafts } = require('../dist/index.js')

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

test('Restart prepares a child and Next preserves the resolved branch and overrides', () => {
  const { configure, predicate, validate } = createForm()(model)
  const age = predicate(pathEq('age'))
  const errors = [[['age'], 'warning']]
  const Form = configure(
    branching(traversal(validate).resolve),
    field(age)(
      ({ Next }) =>
        props =>
          createElement(Next, { ...props, errors })
    ),
    field(pathEq(''))(child),
    field(age)(() => props => {
      assert.equal(props.rootModel, model)
      assert.equal(props.rootValue, value)
      assert.equal(props.model.type, 'number')
      assert.equal('branches' in props, false)
      assert.equal(props.errors, errors)
      return String(props.value)
    })
  )
  assert.equal(render(Form), '42')
})

test('drafts intercepts ordinary changes per mounted form and path', () => {
  const { right, left } = require('fp-ts/Either')
  const handlers = []
  const results = []
  const { configure, validate } = createForm()(model)
  const Form = configure(
    branching(traversal(validate).resolve),
    drafts(),
    field(pathEq(''))(
      ({ Restart }) =>
        parent =>
          ['age', 'another'].flatMap(key =>
            [42, 'hello', 'updated', 'other'].map(previous =>
              createElement(Restart, {
                ...parent,
                key: JSON.stringify([key, previous]),
                path: [key],
                model: model.properties.age,
                value: previous,
                onChange: result => results.push(result),
              })
            )
          )
    ),
    field(() => true)(() => ({ path, value, onChange }) => {
      handlers.push({ key: path[0], value, onChange })
      return null
    })
  )
  const mount = () => {
    render(Form)
    const fields = handlers.splice(0)
    return (key, previous, change) => {
      fields.find(field => field.key === key && field.value === previous).onChange(change)
      assert.equal(results.length, 1)
      return results.pop()
    }
  }
  const first = mount()
  const second = mount()
  assert.deepEqual(first('age', 42, right('hello')), right('hello'))
  assert.deepEqual(first('age', 'hello', right('updated')), right('updated'))
  const error = left([[['age'], 'bad']])
  assert.equal(first('age', 'updated', error), error)
  assert.equal(first('age', 'updated', right(false))._tag, 'Left')
  assert.deepEqual(second('age', 'other', right(1)), right(1))
  assert.deepEqual(first('another', 'other', right(2)), right(2))
  assert.deepEqual(first('age', 'updated', right(0)), right(42))
  assert.deepEqual(first('age', 42, right('')), right('updated'))
})

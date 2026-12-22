import create, { module as field, pathEq } from './index.js'
// @ts-expect-error Renderer contracts are internal.
declare const hiddenRendererProps: import('./index.js').RendererProps

const builder = create()({
  type: 'object',
  properties: { age: { type: 'number' } },
  required: ['age'],
})

const { configure, predicate } = builder
// @ts-expect-error Initialization belongs to the caller.
builder.init
// @ts-expect-error Only configure builds forms.
builder.pipeline
const age = predicate(pathEq('age'))
// @ts-expect-error Unknown schema path.
predicate(pathEq('missing'))

const decorate = field(age)(({ Next }) => props => {
  props.value.toFixed()
  // @ts-expect-error Branch history is private to the traversal.
  props.branches
  // @ts-expect-error Only the factory receives continuations.
  props.Next
  // @ts-expect-error Changes must match the selected value type.
  props.onChange({ _tag: 'Right', right: '42' })
  // @ts-expect-error Continuations require a complete input.
  const invalid = <Next />
  void invalid
  return <Next {...props} path={['other']} errors={[]} />
})
configure(
  decorate,
  field(() => true)(({ Restart }) => props => (
    <Restart {...props} path={['age']} model={{ type: 'number' }} value={42} />
  ))
)
// @ts-expect-error This module requires a model with age.
create()({ type: 'string' }).configure(decorate)

// @ts-expect-error Renderers must return React nodes.
field(age)(() => props => ({ value: props.value }))

const Form = configure(decorate)
type Props = Parameters<typeof Form>[0]
const value: Props['value'] = { age: 42 }
// @ts-expect-error The schema fixes the type of age.
const invalidValue: Props['value'] = { age: '42' }
void [value, invalidValue]

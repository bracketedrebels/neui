import { createRef } from 'react'
import { Field, Pill, Reveal, Row } from './primitives.js'

const button = createRef<HTMLButtonElement>()
;<Field label="Language" meta={<Pill.Action ref={button}>Edit</Pill.Action>}>
  <Reveal open returnFocusRef={button}><Row as="label" htmlFor="code">Code</Row></Reveal>
</Field>
// @ts-expect-error A visual row is not a button.
;<Row disabled>Save</Row>
// @ts-expect-error A label cannot submit a form.
;<Row as="label" type="submit">Value</Row>

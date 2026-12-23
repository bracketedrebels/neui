# Composing a field

Keep values in the form. Supply its caption and actions separately so each can stay in view when the body grows.

```tsx
function Ports() {
  const [values, setValues] = useState(['HDMI'])
  const names = ['HDMI', 'USB', 'DisplayPort']
  return <Field label="Ports" meta={<Pill.Status>{values.length} selected</Pill.Status>}>
    {names.map(name => <Row key={name} as="label"
      leading={<input type="checkbox" name="ports" value={name}
        checked={values.includes(name)}
        onChange={event => setValues(event.target.checked
          ? [...values, name] : values.filter(value => value !== name))} />}>
      {name}
    </Row>)}
  </Field>
}
```

A fieldset provides native grouping. The shared label and optional description remain available to assistive technology. For a section with its own semantics, use Ridge and supply the content directly. Place the controls inside a surface and register the DOM bindings on the client.

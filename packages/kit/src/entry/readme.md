# Editable fields

Keep committed form values in the application. A partially typed address or number may differ from the last valid value. Use the same state update for both arguments of each change callback.

```tsx
function Labels() {
  const [tags, setTags] = useState(['pending'])
  const [draft, setDraft] = useState('')
  return <TagField label="Labels" name="label" tags={tags} draft={draft}
    onChange={(next, text) => { setTags(next); setDraft(text) }} />
}
```

- `TagField` accepts unique strings. Enter adds a trimmed tag at the top. Backspace at the start of the draft focuses the first tag. Delete, Backspace, an exposed action or a full right swipe remove one tag. Undo restores its position. The optional `showGuide` callback determines whether to demonstrate the gesture on touch. The default shows it once per session.
- `SequenceField` accepts `options` as tuples of key, title, optional description and disabled flag. Each item in `steps` has a unique stable `id` and an option `value`. Repeated values are allowed. Open a row to move or remove it. Only current values appear in form data, in order.
- `TextField` grows with text by default. Pass `type="text"` or another supported input type for a single line. Set `limit` to enforce native maximum length. The remaining count appears at 50 or fewer UTF-16 code units.
- `EmailField` uses `value` for text and `applied` for the submitted address. The native email input participates in browser constraint validation. Use `noValidate` on a form that should submit the last valid address even when the draft is incomplete.
- `NumberField` accepts `draft`, `applied`, finite `min < max`, a positive `step` (default 1) and an optional `unit`. Supply an initial applied number on the scale. Focus to open the slider and press Escape to return. Comma and period are accepted as decimal separators.

## Delegated swipes

Call `const dispose = listenForSwipe(document)` for plain HTML and `dispose()` on teardown. React editors share this installation. The direct child action button must have a measurable width. Supply an accessible keyboard path for the same action.

```html
<div class="neui-swipe-right">
  <button type="button" class="neui-swipe-content">Item</button>
  <button type="button" class="neui-swipe-action">Remove</button>
</div>
```

Use the content button to toggle `data-neui-swipe-open="true"` on the row. When closed, set `aria-hidden="true"` and `tabindex="-1"` on the action. Remove those attributes on opening. A full swipe clicks the action on release. Reversing below the threshold or cancelling the pointer leaves the item intact.

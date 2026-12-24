# In-flow form controls

In a Vite application configured for Tailwind CSS 4, run the installer in the application directory. Set `utility` to the short identifier following the scope of the published dependency.

```sh
npx @neui-tools/cli add "$utility"
```

The installer registers the combined Vite plugin and imports the Tailwind entry. The plugin supplies one Landscape scene with a gap, icon animation, focus tracking, ripple and swipe. It writes a generated utility sheet for editor completion. The shipped styles include the masks. Plain CSS applications can use the styles.css export. React 18 or 19 is needed only for the React adapters. Their exit transitions use Leaving directly.

## Native layout

```html
<main class="neui-surface" data-theme="light">
  <section class="neui-ridge" aria-labelledby="caption">
    <header><span id="caption" class="neui-caption">Newsletter</span></header>
    <label class="neui-row neui-focus-trackable neui-ripple">
      <input type="checkbox" name="email">
      <span class="neui-row-copy">Email</span>
    </label>
    <footer><button type="button" class="neui-pill neui-focus-trackable">More</button></footer>
  </section>
</main>
```

Use a direct header, content and a direct footer. An empty footer still pins the bottom edge. Keep the section in the surrounding scroll flow. The measured caption cuts an interval along the original contour. Focus follows the nearest marked target. Use `data-theme="dark"` for luminous check marks. Defaults for the band are 24px in light mode and 64px in dark mode. Set `--neui-band`, `--neui-radius` (24px uniform), `--neui-gap-padding` (9px), `--neui-width` (2px) and `--neui-light-width` (1.5px) as lengths. Top and bottom offsets use `--neui-pin-top` and `--neui-pin-bottom` (8px plus safe areas). Supply controls with native labels and actions. Reduced motion disables animated disclosure.

The binding adds three decorative canvases without wrapping your controls. In the automatic scene, independent rounded grooves travel with the page. The header carries the caption gap, the footer carries the lower corners and a clipped strip connects them. The browser moves these pieces even while JavaScript is busy. Keep `--neui-bg` in sync with the surface colour so text stays hidden under pinned controls.

Focus lights still use the live scene and animate on keyboard focus changes. In browsers with CSS anchor positioning, a single illuminated field can carry the light layer with its focused control between frames. Overlapping shapes, other kinds of relief and a supplied scene canvas use the shared renderer for the entire outline.

## Controlled compositions

Import controls from the React entry. The application owns selection, draft values and persistence. Default action labels are Russian.

```tsx
const channels = [['email', 'Email'], ['chat', 'Chat']] as const

function Delivery() {
  const [values, setValues] = useState<('email' | 'chat')[]>(['chat'])
  return <ChoicePicker label="Delivery" name="delivery"
    options={channels} multiple clearable selected={values} onChange={setValues} />
}
```

- `Ridge` accepts label, header, children and meta. `Field` adds a fieldset with description and error references. `Row` renders a div, label or button. `Pill.Action` defaults to a non-submit button. `Pill.Status` is static. `Icon` accepts name, to and active for reversible motion.
- `Reveal` animates the block or inline axis in flow. A closed panel stops participating in focus and submission immediately. Use returnFocusRef to identify the trigger.
- `ChoicePicker` uses tuples of key, title, optional description and optional disabled flag. Omit multiple for single selection. Set presentation to inline for a permanent list. Selection is promoted on open and retains its order while editing. A search appears above six options. Above forty, rows use a fixed height of 64px. Change `--neui-choice-height` or set virtualized to false for wrapped labels. `RadioField`, `OptionRow` and `Mark` allow smaller compositions. `useVirtualWindow` exposes the visible half-open range for a uniform list in its nearest scrolling container.
- `TagField` adds on Enter. `SequenceField` allows repeated options with distinct step IDs. Drag right by the action width and release, use Delete, or open the action. An interrupted drag cancels. Undo restores the row. For plain DOM use `listenForSwipe(document)` with a .neui-swipe-right container, .neui-swipe-content and a direct button.neui-swipe-action. Provide keyboard access as well.
- `TextField` grows unless given a native input type. A counter appears with 50 characters remaining. `EmailField` and `NumberField` preserve drafts independently of the applied value. The latter requires a finite increasing range and a positive step.
- `CalendarField` and `CalendarRangeField` accept controlled drafts and a date-fns locale. Use `calendarDraft`, `calendarValue` and `calendarRangeValue` to convert complete civil dates. `useCalendar`, `useCalendarGrid` and `useCalendarRange` support custom layouts. Incomplete dates stay out of form data. Dates use YYYY-MM-DD. A range submits name.start and name.end.

## Sharing renderers

For existing integrations disable the corresponding plugin options with `{ landscape: false, icons: false }`. Keep one Landscape plugin with `modifiers: [gap()]`. Merge `fieldIcons` into your icon registry and register `fields: fieldMotion` in presets. Both come from the Vite entry. Focus Tracker shares the default configuration per document. For SSR or custom entry points set `auto: false`, mount the DOM bindings and Landscape scene on the client and dispose both on teardown.

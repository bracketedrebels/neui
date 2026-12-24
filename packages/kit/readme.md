# In-flow form controls

In a Vite application configured for Tailwind CSS 4, run the installer in the application directory. Set `utility` to the short identifier following the scope of the published dependency.

```sh
npx @neui-tools/cli add "$utility"
```

The installer registers the combined Vite plugin and imports the Tailwind entry. The plugin supplies one Landscape scene with gap and freeze modifiers, icon animation, focus tracking, ripple and swipe. It writes a generated utility sheet for editor completion. The shipped styles include the masks. Plain CSS applications can use the styles.css export. React 18 or 19 is needed only for the React adapters. Their exit transitions use Leaving directly.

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

A section with only content can pin both ends. Use a direct header for a caption or search control and a direct footer for actions. Keep the section in the surrounding scroll flow. Focus follows the nearest marked target. Use `data-theme="dark"` for luminous check marks. Top and bottom offsets use `--neui-pin-top` and `--neui-pin-bottom` (8px plus safe areas). Supply controls with native labels and actions. Reduced motion disables animated disclosure.

The caption starts at the left rail. The gap runs up that rail and across the square top-left corner to the end of the caption, with `--neui-gap-padding` (9px) at each end. The top rail follows the last alphabetic baseline. Browsers without CSS text box trimming estimate the descent from the font size and line height.

Rounded corners add `--neui-inset` (11px) to the row radius (24px, or 32px for choices). In a labelled field the bottom-right corner follows a footer pill (12px plus the inset). Set `--neui-radius` to override the main radius. The groove defaults to `--neui-depth: -0.8` and `--neui-width: 2px`. The shipped styles include the compiled Tailwind utilities.

By default, `--neui-band: auto` makes both lamps match the height of the nearest `neui-focus-trackable` in either theme. Mark the whole row to light its full height even when the input is tiny. The light shortens at the ends of the visible contour. Use a length such as `--neui-band: 24px` for a fixed span or `0px` for a point. A fixed span follows the caret in a multiline editor. The automatic span covers the editor.

Adjust the filament thickness with `--neui-light-width` (1.5px) and its glow with `--neui-light-radius` (24px light, 44px dark). Dark surfaces direct light inward with a hard cutoff and disable reflected glow on the scene. The `neui-ripple` press follows the pointer, holds a soft indentation and spreads on release. Keyboard activation uses the centre. Reduced motion, forced colours and engines without pseudo-element animation skip the wave.

For a frame alone, put `neui-ridge` on a section containing the rows. The binding leaves the child list untouched. A CSS border image spans the straight sides. Each end uses a cached background on the corresponding control or a sticky pseudo-element when the control is absent. The browser moves each end and covers the rows beneath it in one step, even between JavaScript frames. There is no viewport height in the side length calculation.

Use an opaque `--neui-bg` matching the surface. The section clips overflow just beyond the outer lip, so put floating menus in the top layer or outside the section. The frame uses the section’s border image and reserves pseudo-elements for the pinned ends. The page must allow PNG data URLs in its image policy.

Focus changes animate along the contour. With CSS anchor positioning, a single illuminated field can carry the light layer with its focused control between frames. During page scrolling, CSS scroll timelines limit this motion to the straight sides. At a pinned corner, the light stays on the groove until the scene paints the next curve. Nested scrollports and browsers without scroll timelines switch to the curve when the scene measures the bend. Overlapping shapes, other kinds of relief and a supplied scene canvas use the shared renderer for the entire outline.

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
- `ChoicePicker` uses tuples of key, title, optional description and optional disabled flag. Omit multiple for single selection. Set presentation to inline for a permanent list. Selection is promoted on open and retains its order while editing. A search appears above six options. Above forty, rows use a fixed height of 64px. Change `--neui-choice-height` or set virtualized to false for wrapped labels. `RadioField`, `OptionRow` and `Mark` allow smaller compositions. `useVirtualWindow` exposes the visible half-open range for a uniform list in its nearest scrolling container. It keeps six extra rows on each side and at least one viewport ahead while scrolling. An explicit `overscan` sets a fixed count on both sides.
- `TagField` adds on Enter. `SequenceField` allows repeated options with distinct step IDs. Drag right by the action width and release, use Delete, or open the action. An interrupted drag cancels. Undo restores the row. For plain DOM use `listenForSwipe(document)` with a .neui-swipe-right container, .neui-swipe-content and a direct button.neui-swipe-action. Provide keyboard access as well.
- `TextField` grows unless given a native input type. A counter appears with 50 characters remaining. `EmailField` and `NumberField` preserve drafts independently of the applied value. The latter requires a finite increasing range and a positive step.
- `CalendarField` and `CalendarRangeField` accept controlled drafts and a date-fns locale. Use `calendarDraft`, `calendarValue` and `calendarRangeValue` to convert complete civil dates. `useCalendar`, `useCalendarGrid` and `useCalendarRange` support custom layouts. Incomplete dates stay out of form data. Dates use YYYY-MM-DD. A range submits name.start and name.end.

## Sharing renderers

For existing integrations disable the corresponding plugin options with `{ landscape: false, icons: false }`. Keep one Landscape plugin with `modifiers: [freeze(), gap()]`. Merge `fieldIcons` into your icon registry and register `fields: fieldMotion` in presets. Both come from the Vite entry. Focus Tracker shares the default configuration per document. For SSR or custom entry points set `auto: false`, mount the DOM bindings and Landscape scene on the client and dispose both on teardown.

# In-flow form controls

In a Vite application configured for Tailwind CSS 4, run the installer in the application directory. Set `utility` to the short identifier following the scope of the published dependency.

```sh
npx @neui-tools/cli add "$utility"
```

## Markup belongs to the application

The application owns every element, sibling, label, action and accessible relationship. CSS styles direct children. Hooks return state, refs and handlers. A provider or effect may pass children through unchanged. Never insert a wrapper, a leading or trailing node, a hidden input or a canvas on behalf of a field. Child and sibling selectors must continue to describe the markup the author wrote.

The installer registers CSS, icon animation, focus tracking, swipe and a Landscape scene with the gap modifier. React 18 or 19 is optional for native bindings. For full control over the scene, disable automatic setup with the plugin option `auto: false`, supply a canvas to `mountLandscape(root, { canvas })` and install the DOM bindings manually. Dispose both on unmount. The renderer can also reuse an existing canvas with id `neui-landscape`.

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

The section itself is the default material surface. Direct header and footer children stick within the surrounding scrollport. A caption marks a measured gap. For a contour that tracks the caption baseline and footer while scrolling, add this explicit child before the header.

```html
<span class="neui-contour ls ls-gap" aria-hidden="true"></span>
```

The binding writes offsets to CSS custom properties. The renderer samples that rectangle on the next scene update. Native scrolling can advance between updates. Set `--neui-pin-top` and `--neui-pin-bottom` for safe areas. Each focus light follows the measured height of the nearest trackable. Set `--neui-band` for a fixed length.

## Document scroll compensation

With automatic mounting disabled, pass one binding per scene through the renderer's public plugin list. Import `scrollTimeline` from the DOM entry point alongside `mountKit`.

```ts
const release = mountKit(document)
const scroll = scrollTimeline(root)
const scene = mountLandscape(root, { canvas, plugins: [scroll] })

// On teardown
scene.dispose()
scroll.dispose()
release()
```

Use a fixed viewport canvas at top zero outside the observed root. Reserve its CSS `translate` for the plugin. The browser moves the last submitted image by the difference between the measured and current document offsets. The buffer stays viewport-sized. A fast swipe can expose an unpainted strip until the next submission.

A visible pinned edge holds the entire layer still. During mixed motion, neighbouring fields can still lag. Nested scrolling and browsers without ScrollTimeline use regular scene updates. The plugin targets vertical document scrolling only.

## Controlled behavior

- `useChoice` provides selection, disclosure, filtering and keyboard navigation. For arrow navigation place a native input inside each row marked with `data-choice-index`. Attach the returned refs to the list, trigger and optional search and sizing row. The application renders the selected values for form submission.
- `useVirtualWindow` independently returns a half-open range for equal-height rows. Keep the full height in flow. Position each visible row at its index times the pitch.
- `useTags` and `useSequence` track removals, restoration and focus. Mark a swipe target with `neui-swipe-right` and supply its action button.
- `useEmail`, `useCaret` and `parseScale` support draft editing. The caller supplies any measurement mirror.
- `useCalendar`, `useCalendarGrid`, `useCalendarDrag` and `useCalendarRange` provide date state and interaction without prescribing controls.

```tsx
const options = [['a', 'Atlas'], ['b', 'Vector']] as const
const { selection, choose } = useChoice({
  options, selected, onChange, multiple: true, presentation: 'inline',
})
return <section className="neui-ridge">
  <header><span className="neui-caption">Projects</span></header>
  {options.map(([id, title]) => <label key={id} className="neui-row neui-focus-trackable">
    <input type="checkbox" checked={selection.has(id)} onChange={() => choose(id)} />
    {title}
  </label>)}
</section>
```

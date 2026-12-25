# In-flow form controls

In a Vite application configured for Tailwind CSS 4, run the installer in the application directory. Set `utility` to the short identifier following the scope of the published dependency.

```sh
npx @neui-tools/cli add "$utility"
```

## Markup belongs to the application

The application owns every element, sibling, label, action and accessible relationship. CSS styles direct children. Hooks return state, refs and handlers. A provider or effect may pass children through unchanged. Never insert a wrapper, a leading or trailing node, a hidden input or a canvas on behalf of a field. Child and sibling selectors must continue to describe the markup the author wrote.

The installer registers CSS, icon animation, focus tracking, swipe and a Landscape scene with the Gap and Sticky Geometry plugins. React 18 or 19 is optional for native bindings. For full control over the scene, disable automatic setup with the plugin option `auto: false`, supply a canvas to `mountLandscape(root, { canvas })` and install the DOM bindings manually. Dispose both on unmount. The renderer can also reuse an existing canvas with id `neui-landscape`.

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

The section supplies one full-height contour. The header and footer scroll with the rows. The caption baseline sits on the top edge of the opening. Each focus light follows the measured height of the nearest trackable. Set `--neui-band` for a fixed length.

## Document scroll compensation

With automatic mounting disabled, pass one binding per scene through the renderer's public plugin list. Import `scrollTimeline` from the DOM entry point alongside `mountKit`.

```ts
const release = mountKit(document)
const scroll = scrollTimeline(root, 'document')
canvas.classList.toggle('document-layer', !!scroll.beforeMeasure)
const scene = mountLandscape(root, { canvas, plugins: [scroll] })

// On teardown
scene.dispose()
scroll.dispose()
canvas.classList.remove('document-layer')
release()
```

The default `scrollTimeline(root)` translates a fixed canvas. For mobile browser toolbars, use `scrollTimeline(root, 'document')` with an absolute canvas outside the observed root. Its existing parent must start at the document origin and clip overflow so the canvas cannot lengthen the page. Reserve CSS `translate` for the plugin.

```css
canvas.material { position: fixed; top: 0; left: 0; width: 100%; height: 100%; pointer-events: none }
.page:has(> .document-layer) { position: relative; overflow: clip }
canvas.material.document-layer { position: absolute; top: -96px; height: calc(100lvh + 192px) }
```

With symmetric margins, the browser scrolls the image with the content. The timeline holds its document position constant within 96px of the last submission, even if the toolbar changes while scrolling. Beyond that distance the timeline keeps the viewport covered, so the image can briefly lag. Larger margins cost more pixels per frame. With zero margins a fast swipe can expose an unpainted strip.

Nested scrolling and browsers without ScrollTimeline or pixel animation ranges use regular scene updates. The plugin targets vertical document scrolling only.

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

## Sticky controls

For an expanded virtual list, add `ls-sticky` to the field and position its direct header and footer with CSS `position: sticky`. Match their insets to `--ls-sticky-top` and `--ls-sticky-bottom`. Keep the caption baseline on the header’s top edge. Install `stickyRidges(root)` alongside the DOM bindings in the manual scene. One contour follows the controls. Both lamps and the caption use the visible perimeter.

Place an absolutely positioned caption just above the header and keep search inside the header. Reserve enough space above the pinned edge for the caption. If the visual viewport shrinks independently of layout, update the insets for both native controls and the canvas. Remove `ls-sticky` on collapse. Keyboard navigation keeps focused rows between the controls. Filtering and closing return to the section’s start even when the header is pinned.

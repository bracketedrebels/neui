# @neui-tools/landscape

Run in your Vite application directory with Tailwind CSS 4 configured.

```sh
npx @neui-tools/cli add landscape
```

The CLI installs the dependency, registers `neuiLandscape()` and imports `@neui-tools/landscape/tailwind.css` in your Tailwind stylesheet. Add the markup and CSS yourself. [Explore the interactive guide](https://bracketedrebels.github.io/neui/?path=/docs/utilities-landscape--docs).

```html
<button class="ls action">Continue</button>
```

```css
.action {
  border: 5px solid transparent;
  border-radius: 24px;
  --ls-elevation: -4;
  --ls-lamp-1-power: 1.5;
  --ls-lamp-1-len: 60%;
  transition: --ls-elevation 250ms ease;
}
.action:hover { --ls-elevation: 3; }
```

## Migrating to 2.0

Replace the previous React refs, contours, glyph registry, benchmark import, styles.css, Vite flags and `--neui-*` settings. There are no compatibility aliases. Move the actual DOM element to position a support. Use `ls` on an element or SVG path and two numbered lamp groups on the same node. The page supplies the base colours. Landscape draws transparent relief and lighting.

## Scene and lifecycle

Vite injects the client into HTML by default. It uses a canvas with id `neui-landscape`, or appends a fixed viewport overlay with pointer events disabled. For your own canvas set its size, position, pointer behaviour and stacking in CSS. The drawing buffer follows its CSS rectangle and device pixel ratio. Set the scene properties on the root HTML element.

For direct WebGL 2 rendering, give each scene a dedicated canvas and let the renderer acquire its context. If you already opened a 2D context, the renderer keeps it and copies the frame into it. To inspect pixels after mounting, draw the canvas onto a separate 2D canvas.

For separate scenes, SSR applications or a custom entry, switch off injection and mount from client code after the DOM exists. Pass a dedicated canvas aligned with each root, outside the tracked subtree. Call `invalidate()` after layout changes that do not resize a tracked node. Call `dispose()` on unmount.

```js
import { mountLandscape } from '@neui-tools/landscape'

const scene = mountLandscape(document.querySelector('.scene'), {
  canvas: document.querySelector('#overlay'),
  onFrame: ({ renderer, boxes, ms, reused }) => console.log(renderer, boxes, ms, reused),
})
```

Scrolling forms can render recessed frames in narrow strips along their outlines. The automatic canvas retains identical frames, including a stationary outline around scrolling content. Supplied canvases repaint on invalidation.

### Freeze a frame for native scrolling

Register `freeze()` alongside `gap()` in the Vite modifier list. The modifier reads cap sizes from CSS before lighting and solving. It leaves the path and its arc distances intact. A layout binding can still shorten the visible contour with `--ls-inset-top` and `--ls-inset-bottom` before resolving the gap and lamps.

Mark the shape with `ls ls-freeze` and set `--ls-freeze-top` and `--ls-freeze-bottom` to lengths that include the corner radii. The default for each is 0px, which leaves the shared renderer active. Reserve room for the wall and bevel with `--ls-freeze-pad` (4px by default). For example, a 26px corner and a 38px lower control can use the following style.

```css
.panel {
  --ls-freeze-top: 26px;
  --ls-freeze-bottom: 38px;
  --ls-freeze-pad: 4px;
  border-image: var(--ls-frame-sides, none) 0 fill / 26px 0 38px / 0 4px stretch;
}
```

The automatic scene exposes three cached PNG images as CSS properties. Stretch the two-pixel `--ls-frame-sides` strip across the section. Place `--ls-frame-top` and `--ls-frame-bottom` on opaque sticky ends using background images, including the outer padding in their sizes. The application supplies this layout and can use pseudo-elements. No child canvases are required. The image policy must allow `data:`. The renderer reuses the images when only the scroll position or length of the straight sides changes.

For inward light on a clockwise box, give both lamps `in: 0%`, `out: 100%` and `soft: 0%` using the numbered properties, for example `--ls-lamp-1-soft: 0%`. Here the positive path normal points into the box. A single lit analytic frame clips the combined halo at the outer lip so a curved lamp cannot spill around its corner. Set `--ls-bounce: 0` on the scene to disable the reflected pass.

Lights stay on the scene canvas. Set `anchor-name: --ls-focus` on the focused control to carry its glow through native scrolling between renders. This requires CSS anchor positioning and a single illuminated shape. For a control pinned to an end, set `--ls-freeze-anchor: top` or `bottom` on the focus target. The overlay holds its pixel scale and reuses the glow when only the other end moves.

All shapes must opt in and be disjoint recessed frames. Use equal circular radii with at most one gap on the top straight, or set a square top-left corner and wrap one gap across it. For example, `border-radius: 0 43px 23px 43px` lets the bottom-right follow a smaller control. Start the gap on the left straight and end it on the top straight. Keep both slices at least as tall as the larger radius, with the left cut and bevel inside the top slice.

The last set of images stays associated with its element while it is off screen. Returning to the viewport reuses that material if the dimensions, cuts and lighting still match. Supplied canvases, unsupported shapes, samples larger than the drawing buffer and scenes requiring a joint pass use the shared renderer. Leaving this mode restores the previous image properties.

The scene root dispatches `landscape:beforemeasure` just before reading layout. A binding can update stale insets here if a script scrolled the page in an earlier animation callback. Write only changed values to avoid scheduling redundant frames.

## Tailwind lamp utilities

Use square brackets for a literal value such as `ls-lamp-2-at-[25%]` and parentheses for a CSS variable such as `ls-lamp-2-at-(--start)`. The same syntax works for other unrestricted numeric and colour utilities.

For either lamp, `ls-lamp-2-span-[25%_50%]` starts at 25% and illuminates the next 50% of the path. The underscore separates start and length. Use `ls-lamp-2-span-full` for 0% and 100%. Replace `2` with `1` for the first lamp. Both span forms are disabled if either start or length has a fixed value or a restricted scale.

## Excluding intervals

Register interval modifiers in your existing Vite plugin. Each name enables one independent cut per support.

```ts
import { freeze, gap, neuiLandscape } from '@neui-tools/landscape/vite'

neuiLandscape({
  entry: 'src/style.css',
  modifiers: [freeze(), gap(), gap('gap-2'), gap('gap-3')],
})
```

For Tailwind utilities, add the matching names after the Landscape plugin in the entry stylesheet. A single default cut needs only `gap()` and `@plugin "@neui-tools/landscape/gap";`. The usual Tailwind prefix applies to all classes.

```css
@plugin "@neui-tools/landscape/gap" {
  names: gap, gap-2, gap-3;
}
```

```html
<div class="ls ls-gap ls-gap-at-[10%] ls-gap-len-[10%]
               ls-gap-2 ls-gap-2-at-[40%] ls-gap-2-len-[10%]
               ls-gap-3 ls-gap-3-at-[70%] ls-gap-3-len-[10%]"></div>
```

With plain CSS, keep the marker classes and set `--ls-gap-at` and `--ls-gap-len` on the support. Both default to `0%`, accept percentages from 0 to 100 and support native transitions such as `transition: --ls-gap-len 200ms ease`. A zero length leaves the support intact.

All cuts use the original arc length. Overlapping cuts merge. Open paths clip at the end and closed loops wrap. With three separate 10% cuts, 70% of the support remains. A point lamp still takes the full transition time and goes dark inside each cut. A longer lamp can light both sides at once. Use `--ls-end-scope: stroke` to taper each exposed tip.

## Build policy

Use Vite 7.2+ or 8. The plugin also works without Tailwind when using plain CSS properties. For a prefixed or restricted build, replace the CLI stylesheet import with the block below and point Vite at the file containing that block.

```js
import { neuiLandscape } from '@neui-tools/landscape/vite'
import tailwind from '@tailwindcss/vite'

export default {
  plugins: [neuiLandscape({ entry: 'src/app.css', canvasId: 'neui-landscape', auto: false }), tailwind()],
}
```

```css
@import "tailwindcss" prefix(tw);
@plugin "@neui-tools/landscape/tailwind" {
  elevation: -4, 0, 3, 8;
  end-scope: stroke;
}
```

Use `tw:ls tw:ls-elevation-vm4` or `tw:ls tw:ls-elevation-v3`. Remove `tw:` without a prefix. A list restricts Tailwind utilities and accepts only registered tokens in CSS. The elevation scale interpolates between stops. One value locks the setting and suppresses its utilities. Omit a key to allow dynamic CSS, including arbitrary utilities such as `ls-end-[24px]`. Source and enabled always stay dynamic. The optional entry is relative to the Vite root. Put the plugin and the Tailwind import in that single file.

## CSS reference

All keys below take the `--ls-` prefix. Set support and lamp values directly on the marked element.

| Support | Default | Effect |
| --- | --- | --- |
| enabled | on | off removes relief and lamps while keeping tracking |
| source | auto | shape follows the border, path uses an SVG path, text uses direct text |
| text-method | surface | outline or skeleton centre line |
| elevation | 3 | signed displacement. Negative values cut grooves that merge on overlap. Deeper floors receive less light |
| width | auto | explicit px, otherwise border width or SVG stroke width, then 1px |
| inset-top / inset-bottom | 0px / 0px | shorten a DOM shape from either edge before measuring the path, without changing layout. An empty shape disappears |
| bevel / edge | 1.5px / 85% | rim extent and highlight strength |
| end / shape | 0px / 0 | taper distance and profile from −3 to 3, positive reaches the plateau sooner |
| end-scope | path | path uses the outermost tips, stroke uses each free tip and skips joins and loops |

Use `--ls-lamp-1-*` and `--ls-lamp-2-*`. Percentages follow the accumulated path length. Moves add no distance. A closed track wraps and an open track clips.

| Lamp key | First / second | Effect |
| --- | --- | --- |
| power | 0 / 0 | intensity |
| color | #fac584 / #65e7da | emitted colour |
| at | 0% / 50% | arc start |
| len | 18% / 18% | lit length, zero gives a point |
| w | 1px / 1px | filament diameter, limited by support width |
| offset | 0px / 0px | displacement from the respective wall, negative moves inward |
| r | 55px / 55px | spill radius |
| in | 100% / 25% | flow toward the first wall (negative path normal) |
| out | 25% / 100% | flow toward the second wall (positive path normal) |
| soft | 24% / 24% | transition between sides |

| Scene | Default | Effect |
| --- | --- | --- |
| sun / sun-angle / sun-color | 1.35 / 315deg / #ffffff | strength, direction clockwise from top, colour |
| sag | 10 | membrane load |
| direct / bounce | 1 / 1.5 | direct and reflected illumination |
| blur | 1 | reflection filter |
| spec / lift | 0.8 / 3px | highlight strength and lamp height relative to the relief (unitless values also denote CSS pixels) |
| amp | 1 | grain amplitude in 8-bit levels, weighted by overlay opacity |

For inward light, raise `out` on lamp 1 and `in` on lamp 2 while the filaments sit on their default walls. On WebGL 2 each filament ends at its own offset. The glow uses samples along the lit interval. The groove walls limit spill according to depth, width and filament offset. Tapering reduces both depth and light intensity without adding a light or boosting the glow at the tip. Overlapping supports share membrane tension and retain individual bevels and edge highlights. Set both `--ls-bevel: 0px` and `--ls-edge: 0%` to isolate the shared relief.

## Limits

Text uses one line of direct text, the bundled Ubuntu Sans Thin face and HarfBuzz, loaded on demand. Set the element to `font: 100 48px/1.2 'Ubuntu Sans'` and `color: transparent` for alignment and native selection. Arbitrary system fonts, nested rich text and complex DOM transforms are unsupported. SVG contours are sampled, with a limit of 18,000 local length units per subpath. WebGL 2 with floating-point render targets provides the full effect. The Canvas 2D fallback has simpler lighting. Zone workers use inline workers with a synchronous fallback. See NOTICE.txt for third-party licences.

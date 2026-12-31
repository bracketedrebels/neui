# Contour relief and lighting

[Explore the interactive guide](https://bracketedrebels.github.io/neui/?path=/docs/utilities-landscape--docs).

Run this command from the application directory with Node.js 24+, npm, Vite 7.2–7.x or 8.x and Tailwind CSS 4.1–4.x.

```sh
npx neuicli add landscape
```

The CLI adds the dependency, registers `neuiLandscape()` in Vite and imports `@neui-tools/landscape/tailwind.css` after Tailwind. For shared or ambiguous configurations, follow the printed instructions. If you already have an earlier major version, review the migration notes before running `npx neuicli add landscape@latest`.

For Sticky or Gap, configure the same Vite instance as shown under **CSS and runtime modules**. The first example uses a transparent border as a guide.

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

## Frame pipeline in 4.0

Replace Vite `modifiers` with `plugins` and remove the separate Gap Tailwind plugin. Replace `support.gaps` with `support.masks` to preserve the original lamp timeline. Vite modules run in registration order before the per-mount plugins of the same phase. Use RxJS operators on a single scene per frame.

[Try the frame pipeline](https://bracketedrebels.github.io/neui/iframe.html?id=utilities-landscape--frame-pipeline&viewMode=story)

| Phase | Contract |
| --- | --- |
| `beforeMeasure` | Read the frame context synchronously. Return an origin in viewport CSS pixels or keep the current one by returning undefined. |
| `beforeGeometry` | Emit one synchronous scene. Preserve element order and kind. Replace individual descriptors before sampling, caching and measuring lengths. |
| `afterMeasure` | Transform the scene before solving. Preserve the frame, support order and elements. Adjust elevations or normalized `masks` and `cuts` on the original arc. Split a wrapping cut at 1. |
| `afterSolve` | Transform a working copy of the CPU height tiles before lighting. Keep tile order and dimensions. Samples are row-major. Grid coordinates times step give CSS pixels. A groove-only scene can have no tiles. |
| `afterRender` | Run synchronously after submission and before the frame observer. GPU work may still be in flight. |

```ts
import { map, tap } from 'rxjs'

const plugin: LandscapePlugin = {
  afterMeasure: map(scene => ({
    ...scene,
    supports: scene.supports.map(s => ({ ...s, elevation: s.elevation * 1.2 })),
  })),
  afterSolve: tap(({ fields }) => {
    for (const { heights } of fields) {
      for (let i = 0; i < heights.length; i++) heights[i] *= 0.8
    }
  }),
}

const scene = mountLandscape(root, { canvas, plugins: [plugin] })
```

Import the mount function and the `LandscapePlugin` type from the public entry point. Hooks run in registration order within each phase. Use the same `frame` object as a WeakMap key for values shared across phases.

In the pipeline example, move **Geometry inset** to shorten the rectangle without resizing the DOM element. Only `afterMeasure` and `afterSolve` may emit asynchronously. Each receives one scene and completion. The first result wins. Empty completion or an error drops that attempt and reports a console error. An operator that never emits blocks subsequent frames until cancellation. Use a timeout for external work. Disposal and canvas replacement unsubscribe pending work. A promise already started may still finish.

Measurement keeps lines, quadratic and cubic Béziers, elliptical arcs and CSS corner profiles in analytic form. Each span retains its origin, such as a side, quadrant, SVG command or glyph. `afterMeasure` receives the original path length in CSS pixels before masks and cuts. Curved lengths use numerical integration where needed and can differ slightly from the old chord sums.

The solver requests an adaptive polyline only when needed. Its distance field, masks and lamps use the same chord distances. Translating a shape reuses its local mesh. Resizing a border reuses unchanged corners. Editing a path reuses unchanged local commands with the same starting points and controls. Scaling or shearing a path remeasures the transformed curves. The GPU can reuse a distance atlas when every tile keeps its size, clipping, packing and subpixel alignment. Moving lights and changes in overlap still use current screen coordinates.

WebGPU and WebGL 2 can also index small scenes by screen region. For two to eight atlas-backed contours, the renderer uses the index when it can skip at least half the contour checks across the grid. Dense small scenes keep the direct loop. This works automatically without extra markup or configuration.

Only one frame runs at a time. Requests during a solve coalesce into one fresh measurement on the next animation tick. Call `invalidate()` after changing external inputs. Solver cache hits still run field operators on fresh copies. Without field operators, the renderer receives the original cached storage.

## Renderer selection and loading

The Vite client and manual mounts use the same checks. The first usable option wins. The `renderer` value in `onFrame` identifies the active renderer.

1. **WebGPU** requires a secure context, an adapter and a device. Compute passes smooth the surface and calculate slopes. The GPU draws contours, direct light and reflections.
2. **WebGL 2** keeps GPU relief and lighting when WebGPU is unavailable. It requires floating-point render targets (`EXT_color_buffer_float`).
3. **Canvas 2D** draws relief in software with simpler lighting. Frame observers receive `CPU`.

Vite builds separate chunks. A successful WebGPU start skips both fallback downloads. If the browser denies a device, the client can skip the WebGPU chunk entirely. A failed import or pipeline setup can trigger another download before the canvas acquires its context. After device loss, a WebGPU canvas needs a replacement device. Switching APIs requires a fresh canvas.

Scenes share a WebGPU device and compiled pipelines. The membrane solver uses up to two workers per scene and can run locally if workers fail. When only the light moves, the renderer reuses the solved surface. Text loads its font and shaping code on demand.

To check a production build, clear site data, disable the browser cache and reload with the Network panel open. Compare the requested scripts with the Vite build output. Shared modules can load alongside the selected renderer.

### Offline use in a PWA

The application owns the service worker. Precaching every JavaScript file downloads all three renderers during installation, even when the page requests only one.

- **Minimise downloads.** Exclude renderer chunks from the precache and cache their versioned URLs on first use. A fallback that has never been cached may be unavailable offline.
- **Guarantee a specific offline path.** Precache its renderer and shared dependencies with the app shell. Include the font and shaping assets for text scenes. Cache all renderers if the app must survive a change in GPU availability offline.

Test after the service worker takes control. Load a scene online, switch to offline mode and reload. Repeat after an update to catch missing chunks. See [Workbox precaching](https://developer.chrome.com/docs/workbox/modules/workbox-precaching) and [runtime caching](https://developer.chrome.com/docs/workbox/caching-resources-during-runtime).

## Motion benchmark

[Open the motion benchmark](https://bracketedrebels.github.io/neui/iframe.html?id=utilities-landscape--motion-benchmark&viewMode=story) in a separate view to isolate it from the other scenes. Choose 32 to 1,024 moving contours. Each carries two dim lamps spanning 20–70% of its path. Five switches isolate different workloads.

- **Travel** moves the figures. A translation changes the field and the positions in the distance atlas. SVG contours reuse their local curves and only translations can reuse the same projected mesh without remeasurement.
- **Shape** stretches and compresses the contours around their centres.
- **Elevation** changes the height or depth of each figure.
- **Orbit** moves the lamps along the contours.
- **Power** changes lamp brightness while keeping the pair’s total power constant.

Choose **All off** and **Replay seed** for a static redraw baseline. Enable one switch at a time and replay at the same viewport, element count and preset. The initial pose stays the same. **Run 10 s** generates a new seed. Compare **Auto** with **WebGL 2** only if the active renderers differ.

After one second of warm-up, Page FPS counts animation callbacks and Scene FPS counts every submitted frame, including frames that reuse the solved surface. Field reuse shows the share of those submissions that skipped a new solve. Engine avg includes the wait for workers up to submission. Frame p95 measures the interval between submissions. These figures do not measure GPU execution time.

## Scene and lifecycle

Vite injects the client into HTML by default. It uses a canvas with id `neui-landscape`, or appends a fixed viewport overlay with pointer events disabled. For your own canvas set its size, position, pointer behaviour and stacking in CSS. The drawing buffer follows its CSS rectangle and device pixel ratio. Set the scene properties on the root HTML element.

Mounting returns immediately. To show a loading indicator, set `auto: false`, supply your own status element and hide it in the first `onFrame` callback. Keep the content accessible if initialization fails. The reported renderer is `WebGPU`, `WebGL 2` or `CPU`.

For direct GPU rendering, give each scene a dedicated canvas and let the renderer acquire its context. If you already opened a 2D context, the renderer keeps it and copies the frame into it. For a magnifier or snapshot, call `drawImage` on a separate 2D canvas inside `onFrame`. Waiting for another animation frame can yield transparent pixels after WebGPU presents the image. When the crop moves or resizes, call `scene.invalidate()` to request a fresh frame.

For separate scenes, SSR applications or a custom entry, switch off injection and mount from client code after the DOM exists. Pass a dedicated canvas aligned with each root, outside the tracked subtree. Call `invalidate()` after layout changes that do not resize a tracked node. Call `dispose()` on unmount.

```js
import { mountLandscape } from '@neui-tools/landscape'

const scene = mountLandscape(document.querySelector('.scene'), {
  canvas: document.querySelector('#overlay'),
  onFrame: ({ renderer, boxes, ms, reused }) => console.log(renderer, boxes, ms, reused),
})
```

## Tailwind lamp utilities

Use square brackets for a literal value such as `ls-lamp-2-at-[25%]` and parentheses for a CSS variable such as `ls-lamp-2-at-(--start)`. The same syntax works for other unrestricted numeric and colour utilities.

For either lamp, `ls-lamp-2-span-[25%_50%]` starts at 25% and illuminates the next 50% of the path. The underscore separates start and length. Use `ls-lamp-2-span-full` for 0% and 100%. Replace `2` with `1` for the first lamp. Both span forms are disabled if either start or length has a fixed value or a restricted scale.

## Excluding intervals

### CSS and runtime modules

Enable modules in the existing Vite configuration. Each one owns its native CSS and client factory. The optional physical stylesheet makes the enabled utilities visible to Tailwind v4 tooling. Commit it for editor support before starting Vite. With plain CSS omit `stylesheet` to load the native declarations through Vite.

```ts
import { gap, neuiLandscape, stickyGeometry } from '@neui-tools/landscape/vite'

neuiLandscape({
  entry: 'src/style.css',
  stylesheet: 'src/landscape.generated.css',
  plugins: [gap(), gap('gap-2'), gap('gap-3'), stickyGeometry()],
})
```

```css
@import "tailwindcss";
@import "./landscape.generated.css";
@import "@neui-tools/landscape/tailwind.css";
```

```html
<div class="ls ls-gap ls-gap-at-[10%] ls-gap-len-[10%]
               ls-gap-2 ls-gap-2-at-[40%] ls-gap-2-len-[10%]
               ls-gap-3 ls-gap-3-at-[70%] ls-gap-3-len-[10%]"></div>
```

With plain CSS, keep the marker classes and set `--ls-gap-at` and `--ls-gap-len` on the support. Both default to `0%`, accept percentages from 0 to 100 and support native transitions such as `transition: --ls-gap-len 200ms ease`. A zero length leaves the support intact.

The membrane inside each raised loop carries no distributed load. A level rim supports a nearly flat centre. Opening a gap releases the rim along that arc, so the centre drops gradually. Both gap modes keep the original loop as the boundary of the unloaded area. Only visible strokes make contact. Interior grooves and other supports still affect the height. The exterior load is controlled by `--ls-sag`. An open SVG arc alone has no enclosed area.

**Interval** uses the default `mask` mode. A point light disappears inside the masked part. **Cut** (`ls-gap-mode-cut` or `--ls-gap-mode: cut`) removes that distance from the lamp timeline. Three disjoint 10% cuts leave a 70% route. All inputs refer to the original length. Overlaps merge, closed loops wrap and open paths clip. Use `--ls-end-scope: stroke` for exposed tips.

### Sticky geometry

[Open Sticky geometry and reference frames](https://bracketedrebels.github.io/neui/iframe.html?id=utilities-landscape--sticky-geometry&viewMode=story). Select **Sticky**, expand all 144 rows, then reverse direction as each edge pins and releases. **Control** disables timeline compensation. **Mixed** uses independent canvases for three groups.

The package includes `stickyGeometry()`. Register it once in the Vite plugin list above. The `ls-sticky` marker constrains the relief of a rectangle before contour sampling. The application owns the header, footer, content clipping and native sticky layout. Keep the section in normal document flow.

For a dedicated viewport overlay, set `auto: false` in `neuiLandscape({ ... })` and mount after the markup exists.

```html
<section id="projects" class="ls ls-sticky ls-sticky-block-[12px] ls-width-[4px]">
  <header>Projects</header>
  <!-- Insert enough rows here to scroll the document. -->
  <footer>Selection</footer>
</section>
<canvas id="relief" aria-hidden="true"></canvas>
```

```css
#projects { border-radius: 24px; padding-inline: 24px; }
#projects header, #projects footer { position: sticky; background: Canvas; padding-block: 16px; }
#projects header { top: 12px; box-shadow: 0 -12px Canvas; }
#projects footer { bottom: 12px; box-shadow: 0 12px Canvas; }
#relief { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; }
```

```ts
import { mountLandscape } from '@neui-tools/landscape'

const scene = mountLandscape(document.getElementById('projects')!, {
  canvas: document.querySelector<HTMLCanvasElement>('#relief')!,
  scrollTimeline: true,
})
// Call scene.dispose() when the section unmounts.
```

| Utilities on the marked rectangle | Effect |
| --- | --- |
| `ls-sticky` | Clamp top and bottom at zero. Physical insets accept lengths, e.g. `ls-sticky-top-[40px]` and `ls-sticky-bottom-[12px]`. |
| `ls-sticky-block-[12px]` | Constrain both block ends. Use `ls-sticky-inline-[8px]` for the inline axis or `ls-sticky-inset-[16px]` for all sides. |
| `ls-sticky-block-start-[12px]` | Constrain only block start. Logical sides follow writing mode and direction. Any logical setting replaces the physical defaults. Unspecified or auto sides remain free. |
| `ls-sticky-inline-start-[8px] ls-sticky-inline-end-auto` | Pin the leading inline edge and leave the trailing one free. |
| `ls-sticky-strength-[0.5]` | Apply half the correction. A 20 px overrun leaves 10 px beyond the limit. The default is 1, `ls-sticky-off` gives zero and 1.5 overshoots by 10 px. |

For plain CSS use the same markers with `--ls-sticky-block-start`, `--ls-sticky-block-end`, `--ls-sticky-inline-start`, `--ls-sticky-inline-end` and `--ls-sticky-strength`. With one rectangle, one scrolling axis, strength 1 and lamps following the contour, both ends track the same browser timeline. Resize reprojects the submitted image until the next exact draw. Corners and lighting can stretch briefly. Changes to mobile browser controls can precede a resize notification.

### Reference frames and attachment

`scrollTimeline` defaults to false. Enable it on a fixed viewport canvas to sample signed document scroll in `frame.reference.measured` before plugins run. Geometry plugins receive viewport bounds after attachment. Use normal document-flow hosts to avoid applying native sticky or fixed offsets twice. Reserve transform, transform-origin, translate and scale on the canvas for presentation.

| Class | Motion for 100 px of positive scroll on the selected axis |
| --- | --- |
| `ls-attachment-world` | −100 px, the default |
| `ls-attachment-block-[0.5]` | −50 px |
| `ls-attachment-viewport` | 0 px |
| `ls-attachment-inline-[-1]` | −200 px |
| `ls-attachment-[1.5]` | +50 px |

Use numeric `--ls-attachment` with optional `-block` and `-inline` overrides. Both lamps inherit contour motion unless overridden, e.g. `ls-lamp-1-attachment-viewport` or `ls-lamp-2-attachment-block-[0.5]`. Detached lamps shift emission samples by the difference in weights times the measured scroll offset and omit the original filament.

A plugin can declare `shape.spans.x` or `shape.spans.y`. Subtract `speed` times the signed scroll delta from each measured endpoint (`start`, `end`) and clamp to `min` and `max`. The upper limit follows the viewport end on resize. Use negative or positive infinity for a free side. Replace or remove the span if a later plugin changes that geometry.

The browser compensates a shared translation per axis. Different motion on one canvas requires redraws and may lag scrolling. Separate fixed canvases support independent groups at the cost of separate lighting and buffers. Structural changes to direct children of tracked hosts trigger remeasurement. Pending solves, new pixels outside the buffer and unsupported timelines still depend on redraws. Nested scroll containers are outside this mode.

### Writing a module

Pass this descriptor in the Vite `plugins` array. The marker is the module name with the configured Tailwind prefix. Put all static declarations in the stylesheet.

```ts
import { definePlugin } from '@neui-tools/landscape/vite'

const inset = definePlugin({
  name: 'ls-inset',
  css: new URL('./inset.css', import.meta.url),
  runtime: new URL('./inset.ts', import.meta.url),
})
```

```css
@property --ls-inset-x { syntax: "<length>"; inherits: false; initial-value: 0px }
@utility ls-inset { --ls-inset-x: 8px }
```

```ts
import { map } from 'rxjs'
import type { PluginFactory } from '@neui-tools/landscape'

const create: PluginFactory = ({ marker }) => ({
  beforeGeometry: map(scene => ({
    ...scene,
    shapes: scene.shapes.map(shape => {
      if (shape.kind !== 'rectangle' || !shape.markers.includes(marker)) return shape
      const x = parseFloat(shape.properties['--ls-inset-x']) || 0
      const { left, width } = shape.bounds
      return { ...shape, bounds: { ...shape.bounds, left: left + x, width: Math.max(0, width - 2 * x) } }
    }),
  })),
})
export default create
```

Rectangles expose clockwise corners starting at top left, each with X and Y radii and a corner shape. Widths start at the top. SVG circles and ellipses use viewport bounds. SVG paths retain command groups and the screen matrix. Text exposes content, method, size and spacing. Replace values immutably. A path moves through its matrix. Editing its bounds alone does not rewrite commands.

## Build policy

Use Vite 7.2+ or 8. The plugin also works without Tailwind when using plain CSS properties. For a prefixed or restricted build, replace the default stylesheet import with the block below and point Vite at the file containing that block.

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
| bevel / edge | 1.5px / 85% | rim extent and highlight strength |
| end / shape | 0px / 0 | taper distance and profile from −3 to 3, positive reaches the plateau sooner |
| end-scope | path | path uses the outermost tips, stroke uses each free tip and skips joins and loops |

With `--ls-width: auto`, each side follows its own CSS border width. Each corner follows its horizontal and vertical radii, scaled together when they overlap. Width interpolates clockwise along the rounded corner by arc length. The existing `--ls-shape` controls both free ends and corner transitions. Zero is linear, positive approaches the next side sooner and negative holds the previous width longer. A square corner has no transition interval. An explicit `--ls-width` sets one band width for the entire path.

```css
.sample {
  border: solid transparent;
  border-width: 4px 16px 8px 0;
  border-radius: 0 48px 24px 12px / 0 32px 16px 12px;
  --ls-shape: 1;
}
```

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
| sag | 10 | downward load on the exterior membrane |
| direct / bounce | 1 / 1.5 | direct and reflected illumination |
| blur | 1 | reflection filter |
| spec / lift | 0.8 / 3px | highlight strength and lamp height relative to the relief (unitless values also denote CSS pixels) |
| amp | 1 | grain amplitude in 8-bit levels, weighted by overlay opacity |

For inward light, raise `out` on lamp 1 and `in` on lamp 2 while the filaments sit on their default walls. On WebGPU and WebGL 2 each filament ends at its own offset. The glow uses samples along the lit interval. The groove walls limit spill according to depth, width and filament offset. Tapering reduces both depth and light intensity without adding a light or boosting the glow at the tip. Overlapping supports share membrane tension and retain individual bevels and edge highlights. Set both `--ls-bevel: 0px` and `--ls-edge: 0%` to isolate the shared relief.

## Limits

Text uses one line of direct text, the bundled Ubuntu Sans Thin face and HarfBuzz, loaded on demand. Set the element to `font: 100 48px/1.2 'Ubuntu Sans'` and `color: transparent` for alignment and native selection. Arbitrary system fonts, nested rich text and complex DOM transforms are unsupported. SVG subpaths longer than 18,000 local units are skipped before scaling. WebGL 2 with floating-point render targets provides the full effect. The Canvas 2D fallback has simpler lighting. Zone workers use inline workers with a synchronous fallback. See NOTICE.txt for third-party licences.

# @neui-tools/landscape

Render cloth relief, cast shadows and two contour lights on DOM elements using one WebGL 2 canvas per document. The default overlay ignores pointer events. A scene with no illumination is transparent. The diffuse surface colour comes from the CSS `background-color` of the canvas or stage and its ancestors. Translucent backgrounds are composited over the page colour. The renderer samples background colours only.

[Interactive examples and playground](https://bracketedrebels.github.io/neui/?path=/docs/utilities-landscape--docs)

## Install

Run this command with Node.js 24+ and npm in the Vite application directory containing `package.json`.

```sh
npx @neui-tools/cli add landscape
```

The CLI adds `@neui-tools/landscape` to `dependencies`, registers `neuiLandscape()` in Vite and imports `@neui-tools/landscape/tailwind.css` after Tailwind in your Tailwind v4 stylesheet. For shared or ambiguous configurations, follow the manual steps printed by the CLI.

## Configure the Vite plugin

To customize the surface or register glyphs, pass options to the existing `neuiLandscape()` call.

```js
// vite.config.js
import { neuiLandscape } from '@neui-tools/landscape/vite'

export default {
  plugins: [neuiLandscape({
    tension: 0.58,
    maxFaceCurvature: 0.55,
    glyphs: { chevron: 'M0 0 L12 8 L0 16 L3 8 Z' },
  })],
}
```

The Vite plugin prepares glyph distance fields and contour tracks at build time. It installs the property registrations and the document runtime from the HTML entry. Mark an existing element with the class `neui-landscape` or the attribute `data-neui-landscape`. A React component can use the same class or `ref={useLandscapeRef()}` from `@neui-tools/landscape/react`. All three forms use the same renderer.

```html
<div class="neui-landscape neui-cast-shadow neui-receive-light medallion"></div>
```

```css
:root {
  --neui-global-light-angle: 0deg;
  --neui-global-light-power: 1;
  background-color: #394147;
}
.medallion {
  width: 8rem;
  aspect-ratio: 1;
  border-radius: 50%;
  --neui-contact: fill;
  --neui-elevation: 8px;
  --neui-light-length: 20%;
  --neui-light-width: 2px;
  --neui-light-strength: 2;
  --neui-light-color: #ffbd76;
}
```

## Choose the canvas

By default the Vite client creates one `canvas[data-neui-landscape-canvas]` inside the non-interactive overlay. Set `--neui-landscape-z` to change the stacking level of that layer.

To place the effect inside your own stacking context, configure a selector at build time:

```js
neuiLandscape({ canvasSelector: '#relief' })
```

```html
<section data-neui-landscape-stage style="position:relative; isolation:isolate">
  <div class="neui-landscape neui-cast-shadow neui-receive-light medallion"></div>
  <canvas id="relief" width="640" height="240" aria-hidden="true"></canvas>
</section>
```

```css
#relief { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 1; }
```

The client uses the first match of `document.querySelector(canvasSelector)` when it is a canvas. It waits while the target is missing and follows removal and replacement, including React route changes. Your application owns the node, its layout, accessibility, pointer behaviour and bitmap dimensions. Give it a dedicated drawing surface; for a responsive sharp bitmap size its width and height attributes to the CSS content size times the device pixel ratio. A positioning wrapper can carry padding and borders. The nearest stage scopes the actors, or the document supplies them when there is no stage. One selector binds one canvas per document.

## Tailwind v4

Import `@neui-tools/landscape/tailwind.css` after `tailwindcss`. Add `neui-cast-shadow` and `neui-receive-light` independently to each figure that needs them. Both are off by default. Removing a marker turns its behaviour off. The same classes work with the plain package stylesheet.

For value utilities, drop the leading `--` from the property name and add a value. Examples include `neui-support-backed`, `neui-light-length-2-25` (25% on the second source), and `neui-light-color-amber-300`. Bare lengths use pixels and bare angles use degrees. For arbitrary values use square brackets, such as `neui-elevation-[-2px]`.

```html
<div class="neui-landscape neui-cast-shadow neui-receive-light aspect-square w-32 rounded-full neui-elevation-(--value)" style="--value: -2px"></div>
```

A slider can set `element.style.setProperty('--value', depth + 'px')`. Keep the class constant so Tailwind finds it at build time. For an auto-injected overlay, `neui-landscape-z-10` sets its stacking level from the stage or root. The [utility tables and live examples](https://bracketedrebels.github.io/neui/?path=/docs/utilities-landscape--docs) cover every property, both light sources and the layout of prepared symbols.

## Runtime properties

| Property (prefix `--neui-`) | Meaning |
| --- | --- |
| `support` | `suspended` (default) or `backed` |
| `contact`, `contour-width` | `fill` (default) or `contour`. With `auto`, the four computed DOM border widths determine the rim |
| `elevation` | Signed length relative to the cloth, initially `0px` |
| `face-curvature`, `bevel` | Signed curvature from −1 to 1 and width of the straight 45° bevel |
| `glyph` | Name of a prepared SVG symbol. The default `none` follows the box dimensions and corner radii |
| `cast-shadow`, `receive-light` | Independent, per-element `on` / `off` flags, both initially `off`. A non-receiver retains the neutral material under global light. A luminous filament can still emit |
| `light-at`, `light-length` | Position and length as percentages of the outer perimeter. 0% length gives a point, 100% a closed line |
| `light-width`, `light-width-2` | Full diameter of each point or arc. Set a CSS length independently for each source. Each defaults to `1px`. A zero width disables the source |
| `light-strength`, `light-color` | Nonnegative power and source colour. Zero power disables the source |
| `light-at-2`, `light-length-2`, `light-strength-2`, `light-color-2` | Independent second source on the inner lip. For a filled shape or coincident lips, both sources travel along the same track |
| `global-light-angle`, `global-light-power` | Root directional light, clockwise from the top. Defaults to `315deg` and `1`. Set power to `0` for local light only |
| `smooth-joints` | Root intersection smoothing, `on` or `off` (default). The lab can enable it after its intersection benchmark |

## Rendering and lifetime

Fixed top-down projection uses an analytic height field for DOM boxes and a precomputed distance field for symbols. The renderer composes overlapping elevations, derives normals from the resulting surface, and caches the result. Moving an emitter reuses that geometry. Global-only scenes skip local-light programs and their image storage. Off-screen contacts remain active while their slopes, shadows or emitters can reach the viewport.

The default overlay adds the lighting difference over the underlying DOM. A static element carrying `data-neui-landscape-stage` limits the document scene to its bounds and descendants. Give it a positioning context. Add `data-neui-landscape-solid` to see the lit backdrop on an opaque canvas.

Outside a Vite HTML entry, import `@neui-tools/landscape/styles.css` and call `mountLandscape(document)` after the body exists. Owners share one installation and release it with `dispose()`. The runtime follows DOM mutations, resizing, scrolling and CSS transitions. Call `refresh()` after imperative stylesheet edits or starting a Web Animations API animation that produces no DOM event.

The model is a height field with one height per screen position. Overhangs, arbitrary 3D meshes, rotated DOM silhouettes, live SVG path morphing and DOM stacking-context occlusion are outside this model. Native controls and text remain interactive. With WebGL 2 unavailable the same surface has a CPU fallback, with worker execution when supported.

The repository includes a [reproducible normal-map comparison](../../apps/surface-lab/bench/normals/README.md) with separate trajectories for moving lights and changing relief.

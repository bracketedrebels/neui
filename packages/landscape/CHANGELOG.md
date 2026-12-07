# @neui-tools/landscape

## 0.1.1

### Patch Changes

- cb34ce7: Reuse the rendered relief and contour lights when a canvas and its figures scroll together, including fractional scroll offsets and returning to a previously visible scene.

## 0.1.0

### Minor Changes

- f19d17b: Add DOM-driven relief and two independent contour lights on a shared canvas, with Vite, Tailwind CSS and React integration.
  
  Set `canvasSelector` to render into an application-owned canvas at its chosen stacking level, including canvases mounted after startup. The default injected canvas exposes `[data-neui-landscape-canvas]`.
- a803f85: Make shadow casting and light reception opt-in for each figure. Replace `neui-cast-shadow-on` and `neui-receive-light-on` with `neui-cast-shadow` and `neui-receive-light`. Remove the corresponding `-off` classes. Figures that previously relied on the implicit defaults need both markers to retain their lighting. The underlying CSS properties now default to `off` and apply only to the element on which they are set.
- 49c9ae2: Add Tailwind v4 utilities for every Landscape property, including live CSS variable bindings and independent controls for both lights. Smooth the fabric around prepared SVG outlines and make the public symbol example resize proportionally.

### Patch Changes

- b9b49b4: Remove diagonal shading creases from curved, filled DOM contacts. Rounded rectangles and squircles now form a smooth dome or hollow inside the bevel in both WebGL and the CPU fallback.

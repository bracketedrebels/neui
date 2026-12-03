# Landscape normal-map benchmark

The Landscape renderer caches an RGBA16F texture containing normal and depth. This comparison builds a temporary alternative that caches only R16F depth and reconstructs the normal from eight packed height samples wherever a light, the sampler, or the compositor needs it. Both use the same Scharr derivative and the same shadow-ray algorithm.

From the monorepo root, on Linux with Node.js, Python 3, Pillow, Mesa llvmpipe and surfaceless EGL/GLES3 installed, run:

```sh
python3 apps/surface-lab/bench/normals/run.py /tmp/neui-normals
```

The optional `--source PATH` points at another Landscape source directory; the patcher reports incompatible source revisions. `--repeats N` changes the number of paired blocks. The output directory receives frame times (milliseconds), captured premultiplied RGBA overlay images, and `report.json`. This experiment changes only a temporary source copy.

## Workload

Two overlapping circular contour contacts at 364 × 236 CSS pixels, DPR 1, each carry one active arc. One rim rises 14 pixels and the other recedes 7 pixels. In the first trajectory both arcs move in opposite directions and the geometry stays fixed. In the second the height of the raised rim varies sinusoidally by ±3 pixels and the arc positions stay fixed. Smoothing of intersections and thin-groove supersampling are inactive for this scene. The key light is active, both receivers and shadow casters are enabled, and the canvas uses transparent overlay composition.

Node records the production renderer's WebGL2 commands. Python submits them in order to a native EGL/GLES3 pbuffer, validates shader compilation, linking and framebuffer completeness, and checks for GL errors. Each block warms one complete 48-frame trajectory then repeats it for measurement. The default uses two blocks per variant in reverse order on the second run. Each frame measures driver submission through `glFinish`. Tracing, argument decoding, image readback, DOM observers, frame scheduling and browser compositing are outside the timer.

## Reference run

Mesa 25.0.7, llvmpipe LLVM 19.1.7, AMD EPYC 7763, four software-rendering threads, 96 measured frames per table cell. The [reference report](./reference-results.json) includes the median from each block and image comparisons for three frames per trajectory.

| Workload | Cached normal p50 / p95 | Reconstructed normal p50 / p95 |
| --- | --- | --- |
| Two moving arcs | 2.53 / 3.12 ms | 2.67 / 3.67 ms |
| Changing relief | 66.57 / 84.95 ms | 66.72 / 85.64 ms |

Caching lowered the median for moving arcs on this software renderer. The geometry result varied across blocks by more than the difference between methods. Across the six inspected frame pairs, the largest mean absolute channel difference was 0.00915 and the largest individual channel difference was 10 on the 0–255 scale. Use a browser/device performance test to assess presented frame rates, other pixel densities and large emitter counts.

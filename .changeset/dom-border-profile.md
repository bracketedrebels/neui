---
'@neui-tools/landscape': minor
---

Follow individual DOM border widths and elliptical corner radii. Apply the existing shape profile to width transitions along rounded corners. Share the same width profile across WebGPU, WebGL 2 and Canvas 2D.

Reuse local contours, gap boundaries and elliptical corner samples across movement and resizing. Avoid rebuilding identical distance atlases on pixel-aligned translations.

Index sparse scenes with two to eight distance tiles in WebGPU and WebGL 2 to reduce per-pixel contour checks.

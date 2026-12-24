---
'@neui-tools/kit': minor
---

Add an optional ScrollTimeline binding for one document-aligned canvas using the Landscape 3 frame hooks. Draw the entire field directly on its section, with the caption and actions in normal flow. Remove sticky caps and per-scroll layout reads.

Use a pixel-based scroll range to keep the canvas aligned when mobile browser controls change the viewport height.

Support symmetric canvas margins and limit scroll compensation to the available pixels during fast flings.

Document top anchoring and large viewport sizing to preserve the lower margin as mobile browser controls hide.

Allow document-positioned canvases to scroll natively within their rendered margins during mobile toolbar transitions.

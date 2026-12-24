---
'@neui-tools/json-schema': minor
---

Add `traversal(validate).redefine(schema)(edit)` to repair edits after a discriminator change. It preserves compatible subtrees and returns the validated value together with its active schema and path-aware decisions.

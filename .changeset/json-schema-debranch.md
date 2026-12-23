---
'@neui-tools/json-schema': minor
---

Add `traversal(validate).debranch(schema)(value)` to project the active schema across declared properties and array positions. The result includes path-aware branch decisions and shares unchanged subtrees. Export `ResolvedSchema` and `BranchPoint` for consumers.

---
"@neui-tools/json-schema": minor
---

Add `normalize(...steps)(schema)` for Draft-07 documents and `compose` for reusable discriminated-schema transformations. The pipeline first separates type-specific constraints into disjoint alternatives. Use `hoistEnum`, `mergeAllOf`, `unwrapOneOf`, `unwrapAnyOf` and `simplifyIf` to prepare schemas for traversal.

---
"@neui-tools/json-schema": minor
---

Add `normalize(...steps)(schema)` for Draft-07 documents and `compose` for reusable discriminated-schema transformations. The pipeline first separates type-specific constraints into disjoint alternatives. Use `hoistEnum`, `mergeAllOf`, `unwrapOneOf`, `unwrapAnyOf` and `simplifyIf` to prepare schemas for traversal.

Each step also has a direct `normalizers/<name>` entry. Use `singletonEnumToConst` before `hoistEnum`, `hoistCommonProperties` for shared object constraints, `constantsToEnum` for distinct constant choices and `simplifyBooleans` for boolean operands. `simplifyIf` also handles conditions determined by constants and enumerations.

Use `normalize(everything)(schema)` to run all built-in normalizers in dependency order, or call `everything(schema)` on an already discriminated document.

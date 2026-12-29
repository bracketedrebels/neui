---
"@neui-tools/json-schema": patch
---

Preserve the accepted values of other properties referencing a discriminator schema when normalizing with `hoistEnum`. Referenced tag schemas retain their original constraints; unrelated references do not prevent enum projection.

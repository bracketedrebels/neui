---
'@neui-tools/landscape': minor
---

Make shadow casting and light reception opt-in for each figure. Replace `neui-cast-shadow-on` and `neui-receive-light-on` with `neui-cast-shadow` and `neui-receive-light`. Remove the corresponding `-off` classes. Figures that previously relied on the implicit defaults need both markers to retain their lighting. The underlying CSS properties now default to `off` and apply only to the element on which they are set.

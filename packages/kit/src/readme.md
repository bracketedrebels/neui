# Form behavior

The application writes all markup. Use native sections with direct header and footer children. The section retains its full layout height while the visible outline follows the controls. Hooks, CSS and delegated handlers never insert siblings or wrappers.

## Sticky controls

Every `neui-ridge` uses one sticky contour, including short fields, collapsed disclosures and lists without a footer. The application owns the direct header, body and optional footer. Set `--neui-sticky-top` (40px) and `--neui-sticky-bottom` (12px) on the field or a parent. Reserve room above the top edge for the caption.

The contour stops shrinking at the larger of the corner diameter and the combined control heights. A shorter field keeps its original height. From that point both ends move together. Focus transitions run when the target changes. During scroll the lights follow the visible perimeter directly.

Automatic setup installs the frame hook. In a manual scene pass `stickyRidges(root)` from the DOM entry alongside the other plugins. Keep the Gap and Sticky Geometry modules enabled in the Vite configuration.

# Form behavior

The application writes all markup. Use native sections with direct header and footer children. The section supplies the full outline, including the complete height of a virtual list. Hooks, CSS and delegated handlers never insert siblings or wrappers.

## Sticky controls

For an expanded virtual list, add `ls-sticky` to the field and position its direct header and footer with CSS `position: sticky`. Match their insets to `--ls-sticky-top` and `--ls-sticky-bottom`. Keep the caption baseline on the header’s top edge. Install `stickyRidges(root)` alongside the DOM bindings in the manual scene. One contour follows the controls. Both lamps and the caption use the visible perimeter.

Place an absolutely positioned caption just above the header and keep search inside the header. Reserve enough space above the pinned edge for the caption. If the visual viewport shrinks independently of layout, update the insets for both native controls and the canvas. Remove `ls-sticky` on collapse. Keyboard navigation keeps focused rows between the controls. Filtering and closing return to the section’s start even when the header is pinned.

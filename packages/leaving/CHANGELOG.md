# @neui-tools/leaving

## 0.2.0

### Minor Changes

- 20d6ee6: Support Vite 8 alongside Vite 7.2 and later in the 7.x series.

## 0.1.0

### Minor Changes

- 380d061: Expose individual Vite plugins for logical AND, ternary and keyed map render sites so custom JSX transforms can run between them. The existing preset still handles all three in one pass.

## 0.0.4

### Patch Changes

- 09a5936: Render live keyed list items directly in React to reduce work when the parent updates. Leaving rows retain their native nodes, local state and refs through exit and Undo.

## 0.0.3

### Patch Changes

- 9be4d60: Collect root transitions in a single browser query when multiple keyed siblings leave together. Each element still waits for its own transitions and can return before its exit finishes.

## 0.0.2

### Patch Changes

- b6df452: Update the npm README to point readers to the English interactive guide and examples.

## 0.0.1

### Patch Changes

- 90fb23c: Move the package to the NEUI workspace, update its repository and documentation links, and include the package license. Existing imports and runtime behavior are preserved.

## 0.0.0

Initial standalone release from [entropy / neui-leaving](https://github.com/bracketedrebels/entropy/tree/82fb2b8fac4ff8e952426a21991d9d0305880ca3/design-system/leaving). Includes the Vite transform, React presence runtime and Tailwind CSS utilities.

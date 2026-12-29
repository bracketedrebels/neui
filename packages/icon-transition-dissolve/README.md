# dissolve

Run from the application directory with Node.js 24+ and npm. If Icons is already configured, add just the transition.

```sh
npx neuicli add icon-transition-dissolve
```

For a new setup with Vite and Tailwind CSS 4, run `npx neuicli add icons icon-transition-dissolve` instead. The CLI configures Icons. The transition adds only a dependency. Import the named export from its root and attach it to the motion policy in the Vite configuration.

```ts
const navigation = definePreset({ fallback: dissolve })
```

Replace cells of a 12 × 12 grid in a deterministic order. The same progress produces the same mask on reversal. The synchronous draw callback accepts ctx, from, to and progress in [0, 1]. It can also be the draw function for one pair. Use icon-preset-navigation on an ancestor and icon-transition on each icon after registering navigation. Both Canvas and Paint Worklet use the same function.

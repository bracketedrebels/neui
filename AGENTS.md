# Working in NEUI

- Use Node.js 24, npm workspaces and the root lockfile. Install from the repository root with `npm ci`.
- Public libraries live in `packages/<utility>`; each owns its manifest, runtime dependencies, exports, tests, README and license. Put shared interactive docs and demos in the private `apps/storybook` workspace.
- Import public package entry points in Storybook and consumer fixtures. Keep framework and build-tool dependencies out of runtime paths that do not need them.
- Preserve published import paths, peer ranges and package names unless a deliberate API change is documented. Exercise the packed consumer when changing the build, exports, CSS or dependencies.
- For changes affecting a published package, add a changeset describing the impact on consumers. CI previews package versions in the feature PR and records them and the release notes in the GitHub Release. Merging to main releases every changed public package in one cycle. Publish its verified GitHub Release archive to npm. Deploy changed Storybook output independently to Pages.
- For runtime changes, run `npm run typecheck`, `npm run coverage` and `npm run test:pack`. For visual or interaction changes, build Storybook and run `npm run test:browser` against that build.
- For leaving, cover the actual transformed JSX and the lifetime of the native element. Exercise cancellation, keyed lists, refs, reduced motion and SSR when the change affects those paths. Keep user-facing examples in sync with what the transform accepts.

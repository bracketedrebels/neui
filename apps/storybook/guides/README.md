# Package guides

Each guide lives in a directory matching the workspace directory under `packages/`. The generator reads that workspace's package name; it is not duplicated in the guide metadata.

Add exactly one `manifest.json`, `manifest.yaml` or `manifest.yml` with a display title, concise descriptive headline, plain-text description and, for an extension, the parent package name:

```json
{ "title": "Example", "headline": "Accessible form controls", "description": "Compose keyboard-accessible controls.", "extends": "@example/core" }
```

Omit `extends` for a root library. There is no separate kind or central list. Missing parents, duplicate identities or routes and cyclic relationships fail discovery.

Bundled extensions can also live in nested guide directories under their owning workspace, each with its own manifest and overview. They must explicitly declare `extends`; their graph identity is derived from the package name and relative path (e.g. `@example/core#plugin`). This keeps bundled and separately published modules in the same graph.

Add `overview.mdx` using Storybook's MDX blocks. Use the title `Utilities/<title>` in its Meta block or the attached CSF metadata, and always set `name="Docs"` explicitly, including attached Meta blocks. Storybook otherwise derives the name from `overview.mdx`, changing the route. The production build verifies all generated routes against the graph. Level-two headings are the page's section navigation. Shared interactive examples remain under `stories/`. The guide graph automatically adds extension links to the parent, including nested extensions. The mobile navigation uses the same graph as the desktop tree.

Wrap wide Markdown reference tables in a focusable `neui-reference-table` region with an accessible label, so the table can scroll independently of the page on narrow screens.

Guide changes stay in this private application and do not change the npm archives.

The build generates `sitemap.xml` from the verified guide graph using the deployment URL in `.storybook/site.json`. The guide layout uses the same canonical URLs, headlines and descriptions in the rendered document head. Keep Search Console verification files in `public/`; Storybook copies them unchanged to each deployment. Only documentation routes are submitted, not individual story canvases. No separate SEO catalog is maintained.

The production build also exports `llms.txt` and `docs/<guide-folder>.md` from the same graph and MDX syntax tree. Markdown includes the package identity, parent and child guide links, npm README link and public interactive guide link. Layout wrappers are removed, tables and code fences preserved, and interactive components link to the visual guide. `Source` blocks support literal code, relative `?raw` imports from this application and the existing package `neui.install` JSON example; unsupported dynamic expressions fail the build rather than being evaluated or silently omitted. Do not copy documentation into a second catalog. The HTML head identifies the Markdown alternative and shared llms.txt. Generate these artifacts automatically, including for new YAML manifests.

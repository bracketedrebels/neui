# Package guides

Each guide lives in a directory matching the workspace directory under `packages/`. The generator reads that workspace's package name; it is not duplicated in the guide metadata.

Add `manifest.json` with a display title and, for an extension, the parent package name:

```json
{ "title": "Example", "extends": "@example/core" }
```

Omit `extends` for a root library. There is no separate kind or central list. Missing parents, duplicate identities or routes and cyclic relationships fail discovery.

Add `overview.mdx` using Storybook's MDX blocks. Use the title `Utilities/<title>` in its Meta block or the attached CSF metadata, so existing direct URLs remain stable. Level-two headings are the page's section navigation. Shared interactive examples remain under `stories/`. The guide graph automatically adds extension links to the parent, including nested extensions. The mobile navigation uses the same graph as the desktop tree.

Guide changes stay in this private application and do not change the npm archives.

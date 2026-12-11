# @neui-tools/cli

From a Vite application with a local package.json, using Node.js 24+ and npm:

```sh
npx @neui-tools/cli add i18n
npx @neui-tools/cli add leaving landscape
```

Names can be combined in any order. npm installs i18n as a development dependency and Leaving and Landscape as application dependencies. In an npm workspace, run the command in the application directory so npm updates its manifest and the root lockfile.

The installer registers the selected Vite plugins. For i18n it enables the TypeScript editor plugin and global marker. For Leaving and Landscape it adds imports to the Tailwind v4 stylesheet. Shared and ambiguous configurations receive manual instructions. Run the command again to complete an interrupted installation.

# @neui-tools/cli

From a Vite application with a local package.json, using Node.js 24+ and npm:

```sh
npx @neui-tools/cli add kit
npx @neui-tools/cli add i18n
npx @neui-tools/cli add leaving landscape focus-tracker
npx @neui-tools/cli add icons
npx @neui-tools/cli add icons icons-iconify
npx @neui-tools/cli add icon-transition-dissolve icon-transition-shift
```

Names can be combined in any order. npm installs i18n as a development dependency and the other utilities as application dependencies. In an npm workspace, run the command in the application directory so npm updates its manifest and the root lockfile.

For form controls, use `add kit` on its own. It registers the combined field plugin and imports its Tailwind stylesheet. For existing Icons or Landscape configurations use the [composition options](https://bracketedrebels.github.io/neui/?path=/docs/utilities-kit--docs) to keep one instance of each plugin.

The installer registers the selected Vite plugins. For i18n it enables the TypeScript editor plugin and global marker. For Icons it seeds the local utility sheet, which Vite refreshes from your registry. The optional transition packages only add dependencies. For Leaving and Landscape it adds imports to the Tailwind v4 stylesheet. Shared and ambiguous configurations receive manual instructions. Run the command again to complete an interrupted installation.

Use `add leaving@1.2.3` to select an exact published version (substitute the desired version). A bare name uses the application's installed version, or resolves npm's latest tag for a new dependency. New registry installs are saved exactly. Each utility publishes its own `neui.install` object in package.json. Both automatic edits and manual instructions come from the selected version. Versions predating the contract require their own manual installation instructions.

### Package manifest contract

Version 1 requires `version: 1` and `dependency` (`dependencies` or `devDependencies`). All integration sections are optional.

| Section | Declared operation |
| --- | --- |
| `vite` | Import `export` from `from` using the preferred identifier `local` and call it in the plugins array. Use `"default"` for a default export. |
| `tailwind.import` | Import this package stylesheet after Tailwind. |
| `tailwind.generated` | Optional application-root filename ending in .generated.css. Seed from the declared stylesheet if missing and import the relative file. |
| `typescript.plugin` | Add this package entry to compilerOptions.plugins. |
| `typescript.reference` | Include this package's ambient type entry. |
| `typescript.settings` | Read the package's JSON `file`. Use `projectKey` and `sourceKey` for the application tsconfig and source directory. Record the selected tsconfig for split projects. |
| `settings.referenceWhen` | Apply the reference if `key` is absent or matches `equals`. Otherwise display the package's `otherwise` instruction. |

The CLI validates the whole requested set before adding new dependencies, then verifies each installed manifest before configuring the project. Changing an existing integration across incompatible versions can also require the migration steps documented by that package.

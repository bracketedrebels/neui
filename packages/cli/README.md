# Install and configure utilities

From a Vite application with a local package.json, using Node.js 24+ and npm:

```sh
npx neuicli add i18n
npx neuicli add morph morph-branching json-schema
npx neuicli add json-schema-import json-schema
npx neuicli add leaving landscape focus-tracker
npx neuicli add icons
npx neuicli add icons icons-iconify
npx neuicli add icon-transition-dissolve icon-transition-shift
```

All commands require Node.js 24 or later. Check `node -v` in the same shell as npx. With nvm, run `nvm install 24` once or `nvm use 24` if installed. Run these commands from any directory.

```sh
npx neuicli list
npx neuicli readme morph
```

`list` discovers @neui-tools packages and checks their latest installation metadata. The legacy `@neui-tools/cli` installer is excluded from discovery, completion, `add` and `readme`. Run `add morph` directly to skip the organization lookup. Use `add morph@latest` to update an installed version.

In a terminal, `readme` formats the npm README at the current width, including headings, code and tables. It prints once without opening a pager or loading images. Set `NO_COLOR=1` for monochrome output. Pipes and files receive the original Markdown.

```sh
npx neuicli readme morph > morph.md
```

If npx reports an unknown npm configuration key before startup, check the indicated npm configuration. For quiet output in scripts, use `npx --loglevel=error neuicli list`.

For Bash, load the names once per shell. Repeat the second line to refresh completion.

```bash
neuicli() { npx neuicli "$@"; }
complete -W "add list readme $(neuicli list)" neuicli
```

Names can be combined in any order. npm installs i18n and json-schema-import as development dependencies and the other utilities as application dependencies. In an npm workspace, run the command in the application directory so npm updates its manifest and the root lockfile.

The installer registers the selected Vite plugins. For json-schema-import it registers the TypeScript 7.1 content mapper in the application tsconfig. Run the compiler with `--runExternalCode`. For i18n it enables the TypeScript editor plugin and global marker. For Icons it seeds the local utility sheet, which Vite refreshes from your registry. The optional transition packages only add dependencies. For Leaving and Landscape it adds imports to the Tailwind v4 stylesheet. Shared and ambiguous configurations receive manual instructions. Run the command again to complete an interrupted installation.

Use `add leaving@1.2.3` to select an exact published version (substitute the desired version). A bare name uses the application's installed version, or resolves npm's latest tag for a new dependency. New registry installs are saved exactly. Each utility publishes its own `neui.install` object in package.json. Both automatic edits and manual instructions come from the selected version. For older releases of morph, morph-branching and json-schema without a `neui` field, the installer adds only a runtime dependency. For other packages, see the manual setup instructions for versions predating the contract.

### Package manifest contract

Version 1 requires `version: 1` and `dependency` (`dependencies` or `devDependencies`). All integration sections are optional.

| Section | Declared operation |
| --- | --- |
| `vite` | Import `export` from `from` using the preferred identifier `local` and call it in the plugins array. Use `"default"` for a default export. |
| `tailwind.import` | Import this package stylesheet after Tailwind. |
| `tailwind.generated` | Optional application-root filename ending in .generated.css. Seed from the declared stylesheet if missing and import the relative file. |
| `typescript.contentMapper` | Set to `true` for a package declaring `typescript.contentMapper.exec`. Append the package to the application tsconfig’s top-level `contentMappers` array. |
| `typescript.plugin` | Add this package entry to compilerOptions.plugins. |
| `typescript.reference` | Include this package's ambient type entry. |
| `typescript.settings` | Read the package's JSON `file`. Use `projectKey` and `sourceKey` for the application tsconfig and source directory. Record the selected tsconfig for split projects. |
| `settings.referenceWhen` | Apply the reference if `key` is absent or matches `equals`. Otherwise display the package's `otherwise` instruction. |

The CLI validates the whole requested set before adding new dependencies, then verifies each installed manifest before configuring the project. Changing an existing integration across incompatible versions can also require the migration steps documented by that package.

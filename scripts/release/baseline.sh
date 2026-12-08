#!/usr/bin/env bash
set -euo pipefail

output="$RUNNER_TEMP/previous.json"
# main at the migration from Changesets release PRs (both packages already on npm).
baseline=fd7d62bf9ea3317bccd7f8528f66e572fe1a5f76
ref=HEAD
if [[ "$GITHUB_REF" == refs/heads/main ]]; then ref=origin/main; fi
if tag=$(git describe --tags --first-parent --abbrev=0 --match 'neui-release-*' "$ref" 2>/dev/null); then
  gh release download "$tag" -p release.json -O "$output"
else
  target=$(git rev-parse HEAD)
  cp scripts/release/snapshot.mjs "$RUNNER_TEMP/snapshot.mjs"
  git checkout --quiet --detach "$baseline"
  npm ci
  npm run build:storybook
  node "$RUNNER_TEMP/snapshot.mjs" "$output"
  git checkout --quiet --detach "$target"
fi

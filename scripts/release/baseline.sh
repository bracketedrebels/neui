#!/usr/bin/env bash
set -euo pipefail

target=$(git rev-parse HEAD)
cp scripts/release/snapshot.mjs "$RUNNER_TEMP/snapshot.mjs"

snapshot_at() {
  git checkout --quiet --detach "$1"
  npm ci
  npm run build:storybook
  node "$RUNNER_TEMP/snapshot.mjs" "$2" "${3:-}"
  git checkout --quiet --detach "$target"
}

previous="$RUNNER_TEMP/previous.json"
ref=HEAD
if [[ "$GITHUB_REF" == refs/heads/main ]]; then ref=origin/main; fi
if tag=$(git describe --tags --first-parent --abbrev=0 --match 'neui-release-*' "$ref" 2>/dev/null); then
  gh release download "$tag" -p release.json -O "$previous"
else
  # main at the migration from Changesets release PRs (both packages already on npm).
  snapshot_at fd7d62bf9ea3317bccd7f8528f66e572fe1a5f76 "$previous"
fi

# Pages records a deployment even for a failed attempt. Use the latest one that succeeded.
pages="$RUNNER_TEMP/previous-pages.json"
endpoint="repos/$GITHUB_REPOSITORY/deployments"
for ((page=1; ; page++)); do
  deployments=$(gh api "$endpoint?environment=github-pages&ref=main&per_page=100&page=$page" \
    --jq '.[] | [.id, .sha] | @tsv')
  if [[ -z "$deployments" ]]; then
    echo null > "$pages"
    break
  fi
  while read -r id sha; do
    succeeded=$(gh api "$endpoint/$id/statuses?per_page=100" --jq 'any(.[]; .state == "success")')
    if [[ "$succeeded" == true ]]; then
      if [[ "$sha" == "$(jq -r .commit "$previous")" ]]; then
        cp "$previous" "$pages"
      else
        snapshot_at "$sha" "$pages" --site-only
      fi
      break 2
    fi
  done <<< "$deployments"
done

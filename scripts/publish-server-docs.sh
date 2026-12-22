#!/usr/bin/env bash
# Commit a Server release's documentation artifact to the `server-docs` branch, which the Docs build
# reads. The release job runs this without installing dependencies.
set -euo pipefail
artifact=${1:?usage: publish-server-docs.sh ARTIFACT VERSION REPOSITORY}
version=${2:?version is required}
repository=${3:?repository URL is required}
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-beta\.[0-9]+)?$ ]] || { echo "Invalid Server version $version" >&2; exit 1; }

checkout=$(mktemp -d)
trap 'rm -rf "$checkout"' EXIT
git clone --quiet --depth=1 --single-branch --branch=server-docs -- "$repository" "$checkout"

if [[ -f "$checkout/$version.json" ]]; then
  cmp "$artifact" "$checkout/$version.json" || { echo "Refusing to replace the published documentation of $version" >&2; exit 1; }
  echo "$version: identical documentation already published"
  exit 0
fi

cp "$artifact" "$checkout/$version.json"
git -C "$checkout" config user.name 'github-actions[bot]'
git -C "$checkout" config user.email '41898282+github-actions[bot]@users.noreply.github.com'
git -C "$checkout" add -- "$version.json"
git -C "$checkout" commit --quiet -s -m "docs(server): add the $version documentation"
git -C "$checkout" push --quiet origin HEAD:refs/heads/server-docs
echo "$version: documentation published"

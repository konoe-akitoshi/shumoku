#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
fixture=$(mktemp -d)
trap 'rm -rf "$fixture"' EXIT
mkdir -p "$fixture/chart" "$fixture/archives" "$fixture/conflict"
for version in 1.0.0 1.0.1; do
  printf 'apiVersion: v2\nname: shumoku\nversion: %s\n' "$version" > "$fixture/chart/Chart.yaml"
  helm package "$fixture/chart" --destination "$fixture/archives" > /dev/null
  bash "$root/scripts/update-helm-repository.sh" "$fixture/archives/shumoku-$version.tgz" \
    "$fixture/repo" https://example.com/charts
  [[ -f "$fixture/first-index.yaml" ]] || cp "$fixture/repo/index.yaml" "$fixture/first-index.yaml"
  sleep 1
done
# Adding 1.0.1 left 1.0.0's entry as it was.
created_of() { awk '/created:/ { c = $0 } /^    version: 1\.0\.0$/ { print c }' "$1"; }
created_before=$(created_of "$fixture/first-index.yaml")
created_after=$(created_of "$fixture/repo/index.yaml")
[[ -n "$created_before" ]] || { echo 'No 1.0.0 entry' >&2; exit 1; }
[[ "$created_before" == "$created_after" ]] || { echo 'Rewrote an earlier entry' >&2; exit 1; }
# Both versions remain downloadable and present in the index.
for version in 1.0.0 1.0.1; do
  test -f "$fixture/repo/shumoku-$version.tgz"
  grep -q "https://example.com/charts/shumoku-$version.tgz" "$fixture/repo/index.yaml"
done
cp "$fixture/repo/index.yaml" "$fixture/index-before.yaml"
bash "$root/scripts/update-helm-repository.sh" "$fixture/archives/shumoku-1.0.1.tgz" \
  "$fixture/repo" https://example.com/charts
cmp "$fixture/index-before.yaml" "$fixture/repo/index.yaml"
# A valid but different archive at the same version must not replace the release.
printf 'description: different contents\n' >> "$fixture/chart/Chart.yaml"
helm package "$fixture/chart" --destination "$fixture/conflict" > /dev/null
if bash "$root/scripts/update-helm-repository.sh" "$fixture/conflict/shumoku-1.0.1.tgz" \
  "$fixture/repo" https://example.com/charts; then
  echo 'Unexpectedly replaced a published chart' >&2
  exit 1
fi
cmp "$fixture/archives/shumoku-1.0.1.tgz" "$fixture/repo/shumoku-1.0.1.tgz"
cmp "$fixture/index-before.yaml" "$fixture/repo/index.yaml"
echo ok

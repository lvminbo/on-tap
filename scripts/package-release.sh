#!/bin/zsh
set -euo pipefail

project="$(cd "$(dirname "$0")/.." && pwd)"
output="${1:-$project/build/releases}"
mkdir -p "$output"
output="$(cd "$output" && pwd)"
cd "$project"

version="$(node -p 'require("./package.json").version')"
package="On-Tap-$version"
temporary="$(mktemp -d "${TMPDIR:-/tmp}/on-tap-release.XXXXXX")"
trap 'rm -rf -- "$temporary"' EXIT
built="$temporary/compiled"
staged="$temporary/$package"

pnpm run build:helper
pnpm exec ray build --exit-on-error --non-interactive -e dist --output "$built"

mkdir -p "$staged/Raycast/scripts" "$staged/Raycast/assets" "$staged/Tinycast/assets"
cp README.md LICENSE 'Install Raycast.command' "$staged/"
cp package.json pnpm-lock.yaml tsconfig.json "$staged/Raycast/"
cp scripts/build-helper.sh "$staged/Raycast/scripts/"
for folder in macos src web; do
  ditto "$folder" "$staged/Raycast/$folder"
done
cp "$built/package.json" "$built"/*.js "$staged/Tinycast/"
for variant in Raycast Tinycast; do
  cp assets/icon.png "$staged/$variant/assets/"
  helper="$staged/$variant/assets/On Tap.app"
  ditto 'assets/On Tap.app' "$helper"
  codesign --verify --strict "$helper"
done

ditto -c -k --keepParent "$staged" "$temporary/$package.zip"
unzip -tq "$temporary/$package.zip"
mv "$temporary/$package.zip" "$output/$package.zip"
printf '%s\n' "$output/$package.zip"

#!/bin/zsh
set -euo pipefail

project="$(cd "$(dirname "$0")/.." && pwd)"
output="${1:-$project/build/releases}"
mkdir -p "$output"
output="$(cd "$output" && pwd)"
cd "$project"

version="$(node -p 'require("./package.json").version')"
package="On-Tap-$version"
signing_identity="${ON_TAP_SIGN_IDENTITY:--}"
notary_profile="${ON_TAP_NOTARY_PROFILE:-}"
if [[ -n "$notary_profile" && "$signing_identity" == "-" ]]; then
  printf '%s\n' 'Set ON_TAP_SIGN_IDENTITY to a Developer ID Application identity before notarizing.' >&2
  exit 1
fi
temporary="$(mktemp -d "${TMPDIR:-/tmp}/on-tap-release.XXXXXX")"
trap 'rm -rf -- "$temporary"' EXIT
built="$temporary/compiled"
staged="$temporary/$package"
app="assets/On Tap.app"

pnpm run build:helper
pnpm exec ray build --exit-on-error --non-interactive -e dist --output "$built"
node checks/capture.cjs "$built"
if [[ -n "$notary_profile" ]]; then
  submission="$temporary/$package-notarization.zip"
  result="$temporary/notary-result.json"
  ditto -c -k --keepParent "$app" "$submission"
  xcrun notarytool submit "$submission" --keychain-profile "$notary_profile" --wait --output-format json > "$result"
  if ! node -e 'process.exit(require(process.argv[1]).status === "Accepted" ? 0 : 1)' "$result"; then
    cat "$result" >&2
    exit 1
  fi
  xcrun stapler staple "$app"
  xcrun stapler validate "$app"
fi
mkdir -p "$staged/Raycast/scripts" "$staged/Raycast/assets" "$staged/Tinycast/assets"
cp README.md LICENSE 'Install Raycast.command' "$staged/"
mkdir -p "$staged/docs"
cp docs/on-tap-demo.gif "$staged/docs/"
cp package.json pnpm-lock.yaml tsconfig.json "$staged/Raycast/"
cp scripts/build-helper.sh "$staged/Raycast/scripts/"
for folder in macos src web; do
  ditto "$folder" "$staged/Raycast/$folder"
done
cp "$built/package.json" "$built"/*.js "$staged/Tinycast/"
for variant in Raycast Tinycast; do
  cp assets/icon.png "$staged/$variant/assets/"
  helper="$staged/$variant/assets/On Tap.app"
  ditto "$app" "$helper"
  codesign --verify --strict "$helper"
  if [[ -n "$notary_profile" ]]; then xcrun stapler validate "$helper"; fi
done

ditto -c -k --keepParent "$staged" "$temporary/$package.zip"
unzip -tq "$temporary/$package.zip"
mv "$temporary/$package.zip" "$output/$package.zip"
printf '%s\n' "$output/$package.zip"

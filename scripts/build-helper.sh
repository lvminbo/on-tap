#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")/.."

app="assets/On Tap.app"
exe="$app/Contents/MacOS/OnTap"
resources="$app/Contents/Resources"
mkdir -p "$app/Contents/MacOS" "$resources/web" "$resources/en.lproj" "$resources/zh-Hans.lproj" build-support
cp macos/Info.plist "$app/Contents/Info.plist"
cp web/index.html web/app.css web/*.js "$resources/web/"
mkdir -p "$resources/web/vendor"
cp web/vendor/*.js "$resources/web/vendor/"
printf '"CFBundleDisplayName" = "On Tap";\n' > "$resources/en.lproj/InfoPlist.strings"
printf '"CFBundleDisplayName" = "轻记";\n' > "$resources/zh-Hans.lproj/InfoPlist.strings"
swift macos/MakeIcon.swift assets/icon.png
mkdir -p build-support/AppIcon.iconset
for size in 16 32 128 256 512; do
  name="icon_$size"x"$size"
  sips -z $size $size assets/icon.png --out "build-support/AppIcon.iconset/$name.png" >/dev/null
  sips -z $((size*2)) $((size*2)) assets/icon.png --out "build-support/AppIcon.iconset/$name@2x.png" >/dev/null
done
iconutil --convert icns build-support/AppIcon.iconset --output "$resources/AppIcon.icns"
swiftc -O -target arm64-apple-macosx15.0 macos/Library.swift macos/main.swift -o "$exe"
identity="${ON_TAP_SIGN_IDENTITY:--}"
if [[ "$identity" == "-" ]]; then
  codesign --force --sign - "$app"
else
  codesign --force --timestamp --options runtime --sign "$identity" "$app"
fi
codesign --verify --strict "$app"

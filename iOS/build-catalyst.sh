#!/bin/bash
# Build Hum for iPhone as a Mac Catalyst app, so it can be compiled and tried on a Mac that has only the
# Command Line Tools. This is a test vehicle; the iPhone app itself is built from Hum.xcodeproj in Xcode.
set -euo pipefail
cd "$(dirname "$0")"
app="$PWD/build/Hum Phone.app"
contents="$app/Contents"
rm -rf "$app"
mkdir -p "$contents/MacOS" "$contents/Resources"

./assemble-web.sh "$contents/Resources"

# The same Info.plist as the iPhone app, with the build settings filled in and the keys macOS needs.
# Its own bundle id keeps its web data and library away from the installed Hum for Mac.
sed -e 's/\$(EXECUTABLE_NAME)/HumPhone/' -e 's/\$(PRODUCT_BUNDLE_IDENTIFIER)/com.rtensorlabs.hum.ios.catalyst/' \
    Info.plist > "$contents/Info.plist"
plist() { /usr/libexec/PlistBuddy -c "$1" "$contents/Info.plist"; }
plist "Delete :LSRequiresIPhoneOS"
plist "Delete :UILaunchScreen"
plist "Set :CFBundleDisplayName Hum Phone"
plist "Set :CFBundleName Hum Phone"
plist "Add :CFBundleIconFile string Hum"
plist "Add :LSMinimumSystemVersion string 14.0"
plist "Add :UIDeviceFamily array"
plist "Add :UIDeviceFamily:0 integer 6"
xcrun swift ../macOS/tools/AppIcon.swift "$PWD/build/Hum.iconset"
iconutil -c icns "$PWD/build/Hum.iconset" -o "$contents/Resources/Hum.icns"

sdk="$(xcrun --sdk macosx --show-sdk-path)"
support="$sdk/System/iOSSupport"
shared=()
while read -r file; do shared+=("../$file"); done < shared-sources.txt
xcrun swiftc -swift-version 5 -O -parse-as-library -target "$(uname -m)-apple-ios17.0-macabi" -sdk "$sdk" \
    -Fsystem "$support/System/Library/Frameworks" -I "$support/usr/lib/swift" -L "$support/usr/lib/swift" \
    Sources/*.swift "${shared[@]}" -o "$contents/MacOS/HumPhone"
codesign --force --sign - "$app"
printf '%s\n' "$app"

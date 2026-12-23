#!/bin/bash
# Build Hum.ipa for SideStore, AltStore or another tool that signs it with the person's own Apple ID.
# Needs Xcode, but no account: the app in it is not signed.
set -euo pipefail
cd "$(dirname "$0")"
# Use Xcode even where the Command Line Tools are the selected developer folder.
if [[ -z "${DEVELOPER_DIR:-}" && -d /Applications/Xcode.app ]]; then
    export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
fi
xcodebuild -project Hum.xcodeproj -scheme Hum -configuration Release -destination 'generic/platform=iOS' \
    -derivedDataPath build/xcode CODE_SIGNING_ALLOWED=NO -quiet build
app=build/xcode/Build/Products/Release-iphoneos/Hum.app
for file in Hum index.html Phone.js TitleWords.js SongMatching.js engine/engine.js spotify/catalogue.js; do
    [[ -s "$app/$file" ]] || { echo "error: $file is missing from the app" >&2; exit 1; }
done
rm -rf build/ipa
mkdir -p build/ipa/Payload
cp -R "$app" build/ipa/Payload/
(cd build/ipa && zip -qry Hum.ipa Payload)
printf '%s\n' "$PWD/build/ipa/Hum.ipa"

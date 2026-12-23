#!/bin/bash
# Put Hum's phone page, the scripts it shares with the Mac app, and the provider engines it shares with
# Android into <resources folder>. Used by build-catalyst.sh and by the Xcode project's build phase.
set -euo pipefail
out="${1:?usage: assemble-web.sh <resources folder>}"
cd "$(dirname "$0")"
mac=../macOS assets=../app/src/main/assets
mkdir -p "$out/engine" "$out/spotify"
cp Web/{index.html,Phone.css,Device.js,Phone.js} "$out/"
cp "$mac"/Sources/{Tokens.css,Icons.js,Hum.js,SongMatching.js,Providers.js,Start.js} "$out/"
# The words both apps read song titles with, as in macOS/build.sh.
{ printf 'const songTitleWords = '; cat ../app/src/main/resources/song-title-words.json; printf ';\n'; } > "$out/TitleWords.js"
# The small helpers and first icon set still live in the Mac design prototype, as in macOS/build.sh.
awk '/^const P=/{copy=1} /^\/\* ---------- demo catalogue/{exit} copy' "$mac/design/hum-mac-discover.html" > "$out/Chrome.js"
[[ -s "$out/Chrome.js" ]] || { echo "error: Chrome.js could not be cut from the Mac prototype" >&2; exit 1; }
cp "$assets"/engine/{index.html,engine.js} "$out/engine/"
cp "$assets/spotify/catalogue.js" "$out/spotify/"

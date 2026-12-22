#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")"
app="$PWD/build/Hum.app"
resources="$app/Contents/Resources"
mkdir -p "$app/Contents/MacOS" "$resources"

# Use the approved prototype's window, styling and icons without its demo catalogue.
awk '/^<script>/{exit} /^<\/head>/{print "<link rel=\"stylesheet\" href=\"Tokens.css\">"; print "<link rel=\"stylesheet\" href=\"Theme.css\">"; print "<link rel=\"stylesheet\" href=\"Hum.css\">"} {print}' \
    design/hum-mac-discover.html | sed -e 's/<label class="search">/<label class="search-box">/' \
    -e 's|<div class="logo"><svg.*</svg>hum</div>|<div class="logo"><img src="HumMark.png" alt="">hum</div>|' \
    -e 's/<button data-act="nowAlbum"/<button class="cov-btn" data-act="nowAlbum"/' > "$resources/index.html"
awk '/^const P=/{copy=1} /^\/\* ---------- demo catalogue/{exit} copy' \
    design/hum-mac-discover.html > "$resources/Chrome.js"
cat >> "$resources/index.html" <<'HTML'
<script src="Chrome.js"></script>
<script src="Icons.js"></script>
<script src="Hum.js"></script>
<script src="Providers.js"></script>
<script src="Start.js"></script>
</body>
</html>
HTML
cp Sources/Tokens.css Sources/Theme.css Sources/Hum.css Sources/Icons.js Sources/Hum.js Sources/Providers.js Sources/Start.js "$resources/"
mkdir -p "$resources/engine" "$resources/spotify"
cp ../app/src/main/assets/engine/{index.html,engine.js} "$resources/engine/"
cp ../app/src/main/assets/spotify/catalogue.js "$resources/spotify/"
cp Info.plist "$app/Contents/Info.plist"
xcrun swift tools/AppIcon.swift "$PWD/build/Hum.iconset"
iconutil -c icns "$PWD/build/Hum.iconset" -o "$resources/Hum.icns"
cp "$PWD/build/Hum.iconset/icon_32x32@2x.png" "$resources/HumMark.png"

arch="$(uname -m)"
dsp_flags=()
frameworks="$app/Contents/Frameworks"
if [[ -n "${HUM_DSP_SOURCE:-}" ]]; then
    private_source="$(cd "$HUM_DSP_SOURCE" && pwd)"
    private_build="$private_source/build/portable-macos"
    MACOSX_DEPLOYMENT_TARGET=14.0 python3 -B "$private_source/scripts/build_portable_dsp.py" --output "$private_build"

    private_module="$PWD/build/private-module"
    mkdir -p "$frameworks" "$private_module"
    ln -sfn "$private_source/portable/include/rtensor_downmix.h" "$private_module/rtensor_downmix.h"
    cat > "$private_module/module.modulemap" <<'MODULE'
module HumPrivateDownmix {
    header "rtensor_downmix.h"
    export *
}
MODULE
    library="$frameworks/librtensor_downmix.dylib"
    cp "$private_build/host/librtensor_downmix.so" "$library"
    install_name_tool -id @rpath/librtensor_downmix.dylib "$library"
    codesign --force --sign - "$library"
    dsp_flags=(-I "$private_module" -L "$frameworks" -lrtensor_downmix
        -Xlinker -rpath -Xlinker @executable_path/../Frameworks)
else
    rm -f "$frameworks/librtensor_downmix.dylib"
fi

xcrun swiftc -swift-version 5 -O -target "$arch-apple-macosx14.0" \
    ${dsp_flags[@]+"${dsp_flags[@]}"} Sources/HumApp.swift Sources/Platform.swift Sources/PlayerBridge.swift Sources/LocalPlayer.swift Sources/StereoDownmix.swift \
    Sources/OriginalDownmix.swift Sources/SurroundPlayback.swift Sources/ProviderRuntime.swift Sources/OnlinePlayer.swift \
    Sources/AudioCache.swift Sources/AppleMusicPlayer.swift Sources/NowPlaying.swift -o "$app/Contents/MacOS/Hum"
codesign --force --sign - "$app"
printf '%s\n' "$app"

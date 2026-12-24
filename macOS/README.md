# Hum for Mac

Build from the repository root on a Mac with the Xcode Command Line Tools:

```sh
./macOS/build.sh
open macOS/build/Hum.app
```

The page scripts have tests that run without Xcode: `node --test macOS/test/`.

The build targets macOS 13 or later and produces a locally signed app for the build Mac’s architecture. Its AppKit window hosts the interface from the approved Hum layout, with playback handled by AVFoundation.

Hum for iPhone uses many of these files as they are; `iOS/shared-sources.txt` and `iOS/assemble-web.sh` list them. After changing one, build both apps (`./iOS/build-catalyst.sh` builds the iPhone app on a Mac). Code that needs AppKit goes in `Platform.swift`.

Use **File → Import Audio** (⌘O) to add music. Hum copies the selected files into `~/Library/Application Support/Hum/LocalLibrary`. Home and Discover use the imported library.

When playing a supported local surround file, click **Downmix** beside the track title to compare stereo downmix playback with **Front L/R**. Both modes share the selected renderer’s gain and delay. Hum remembers the selected mode. Mono, stereo, and files without a supported speaker layout use regular AVFoundation playback.

### Build with the original Downmix Renderer

If you have access to the separate private renderer repository, check out its
`rtensorlabs/android-dsp` branch in a separate directory and provide that path:

```sh
HUM_DSP_SOURCE=/absolute/path/to/portable-renderer-checkout ./macOS/build.sh
```

This bundles the original ABI 3 engine. Hum uses it for recognized surround layouts
at 48, 96, and 192 kHz. Synthetic upmix is disabled. Other surround files with
recognized speaker positions use the built-in downmix, which omits LFE. The mode
picker shows the engine used for the current file. A build without
`HUM_DSP_SOURCE` uses the built-in downmix for all supported surround files.

### Settings and online music

Open **Hum → Settings** (⌘,) to choose a recommendation source, connect an
account, change appearance, manage local imports, or control Hum’s local
listening history. Local is the default. YouTube Music adds search, Home,
Discover, radio, playlists and available lyrics. Spotify is a metadata connector
for recommendations, library, collections and radio. Hum checks the local library
and YouTube Music for a matching recording when you pick a Spotify track.

Provider help links use the macOS default browser. Catalogue sync uses Hum’s
WebKit account session. To sync, choose **Accounts → Sign in**, complete the
provider sign-in, then **Verify
connection**. Spotify’s web catalogue integration depends on its current player
and may require reconnecting.

Hum plays YouTube Music’s Opus audio, the same as on Android, and AAC for recordings
without it. Apple’s player cannot open WebM, so `OpusStream.swift` shows it the same
packets as an MP4 file while they download; the comment in `macOS/test/OpusStreamTest.swift`
says how to test that. Up Next follows
the loaded songs in the selected list. Spotify songs use a matching local file
or YouTube Music recording when available. Timed lyrics and additional Android
playback sources are pending on Mac.

### Updates

Hum looks for a newer version twice a day and under **Settings → About**, in
[update.json](update.json) on the `mac` branch, and replaces itself when you choose
**Update and Restart**. It only accepts a file signed with the project's update key.
`tools/sign-update.swift` makes that file for each release.

The original interactive design preview is [hum-mac-discover.html](design/hum-mac-discover.html).

# Hum — a music player for Android

Hum (package `labs.rtensor.music`) is a native Android player from RTensorLabs, built around a simple goal:

> **Find what you enjoy, then play the best available matching recording in one app.**

Pick a colour palette and accent, keep the player pinned above a floating navigation
pill, and find every option on one scrolling Settings page. Android 9+ is required.

### Hum on other devices

- **Android:** in [releases](https://github.com/RTensorLabs/Hum/releases), take `Hum.apk` from the newest
  release named “Hum 0.4.0 beta …”. The same page also lists the Mac and iPhone releases.
- **Mac:** the newest release named “Hum for macOS”.
- **iPhone (test version):** [Hum for iPhone](https://github.com/RTensorLabs/Hum/releases/tag/v0.1.2-ios) needs iOS 17
  or later, a Mac or Windows PC for the first setup, and renewing every 7 days, which is Apple’s rule for free
  Apple IDs. It has not run on a real iPhone yet. Follow the
  [step-by-step guide](#install-hum-on-an-iphone) below.

### What Hum does now

- **Your playlists in one place.** Library → Playlists shows Spotify, YouTube Music and
  on-phone playlists. Import more from a file or a whole folder.
- **Keeps playing.** Long playlists play to the end and radio keeps adding songs, even
  after you swipe the app away.
- **Up next is yours.** Drag songs to reorder, swipe left to remove, shuffle or repeat.
- **Speed dial** on Home, and **Your recap** of minutes, top songs and top artists
  (Settings → About or Library → History).
- **Your own colours.** Settings → Appearance has themes, palettes and accent colours.
- **Take your music with you.** Import songs from the phone and export downloads to a folder.
- **Updates on Home,** with release notes before you install. **Send feedback** is in
  Settings → About.

YouTube refuses some songs, more often to signed-out players. Hum tries other routes and
recordings, then says so or skips the song. One route needs Google to approve the phone, so
signing in to YouTube in Settings may help.

See [CHANGELOG.md](CHANGELOG.md) for every release.

## Install Hum on an iPhone

Hum is not in the App Store. You install it with your own free Apple ID, using one of the free tools below.

**This is a test version. It has run in Apple's iPhone simulator, but not on a real iPhone yet.** Please
[report what goes wrong](https://github.com/RTensorLabs/Hum/issues), with your iPhone model and iOS version.

### Conditions

- An iPhone with a passcode, on **iOS 17 or later**.
- A Mac or a Windows PC and a cable, at least for the first setup.
- An Apple ID. A free one is enough, and it does not have to be the one the iPhone uses.
- **Hum stops opening after 7 days unless it is renewed.** This is Apple's rule for free Apple IDs. Choose
  below how you want to renew it. If the 7 days run out, renew it then; your music is still there.
- **Do not delete Hum to renew or update it.** That deletes the songs and playlists you keep in it.
- A free Apple ID allows 3 such apps at a time, SideStore or AltStore included, and 10 new ones a week.
- You enter your Apple ID in iloader, SideStore or AltStore, never in Hum. These are separate projects, not
  made by Hum. You can make a second Apple ID for them.
- YouTube Music works without signing in. Spotify needs you to sign in inside Hum. It is used for its
  catalogue and suggestions; the sound comes from YouTube Music or from your own files.
- Not in the iPhone version: Apple Music, downloads, an iPad or landscape layout, widgets and CarPlay.

### Which way?

| | Renewing | Computer |
| --- | --- | --- |
| **A. iloader** | By cable, every 7 days | Every time |
| **B. SideStore** | On the iPhone | For the first setup, and sometimes after an iOS update |
| **C. AltStore Classic** | By itself, on the same Wi-Fi as your computer | On, with AltServer running |

To try Hum once, choose A. To keep it, choose B or C. B has more steps, and changed in December 2026: Apple
removed LocalDevVPN, the app SideStore used until then, from the App Store. If B does not work for you, use C.

### Every way starts like this

1. **Windows only:** install iTunes [from Apple](https://www.apple.com/itunes/download/win64) for A and B. For C,
   follow AltStore's guide.
2. Connect the iPhone by cable, unlock it and tap **Trust**.
3. After the first app is installed, on the iPhone:
   - Settings > General > VPN & Device Management: tap your Apple ID, then **Trust**.
   - Settings > Privacy & Security > **Developer Mode**: turn it on. The iPhone restarts.

### A. iloader

1. Install iloader: [Mac](https://github.com/nab138/iloader/releases/latest/download/iloader-darwin-universal.dmg)
   or [Windows](https://github.com/nab138/iloader/releases/latest/download/iloader-windows-x64.msi).
2. Download `Hum.ipa` from the [releases](https://github.com/RTensorLabs/Hum/releases).
3. In iloader, sign in with your Apple ID, choose your iPhone, then **Import IPA** and `Hum.ipa`.

Do step 3 again within 7 days to renew it, or to install a new version.

### B. SideStore

1. Install iloader as in A. Sign in, choose your iPhone, then **Install SideStore (Stable)**.
2. On the iPhone, install [WireGuard](https://apps.apple.com/app/wireguard/id1441195209) from the App Store.
3. In SideStore, open Settings > User Customizations. Tap **Export WireGuard Config** and open the file in WireGuard.
4. In the same place turn on **EMProxy (WireGuard) Server**, then close SideStore and open it again.
5. In Settings > Developer Options tap **Start EMProxy**. Then turn the tunnel on in WireGuard.
6. In SideStore, sign in with the same Apple ID as in iloader. In **My Apps**, tap **7 DAYS** next to SideStore.
   When that finishes, the setup is done.
7. Add Hum, as below.

SideStore renews in the background when it can, on Wi-Fi with the WireGuard tunnel on. Look at the day counter
in My Apps now and then, and tap it when it gets low. If you still have LocalDevVPN from before, use it
instead of steps 2 to 5.

After an iOS update SideStore may stop renewing. Then
[make its pairing file again](https://docs.sidestore.io/docs/advanced/pairing-file) in iloader, by cable. More
help: [SideStore's guide](https://docs.sidestore.io/docs/installation/install) and its
[common issues](https://docs.sidestore.io/docs/troubleshooting/common-issues).

### C. AltStore Classic

1. Follow AltStore's guide for [Mac](https://faq.altstore.io/altstore-classic/how-to-install-altstore-macos) or
   [Windows](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows).
2. Let AltServer start with the computer. AltStore renews its apps when the iPhone is on the same Wi-Fi.
3. Add Hum, as below.

### Add Hum to SideStore or AltStore

Open this address in Safari on the iPhone, for SideStore or for AltStore:

    sidestore://source?url=https://raw.githubusercontent.com/RTensorLabs/Hum/ios/iOS/sidestore.json
    altstore://source?url=https://raw.githubusercontent.com/RTensorLabs/Hum/ios/iOS/sidestore.json

Then install Hum from the source. New versions appear there as updates. From version 0.1.2 Hum also tells
you about them itself: a dot appears on Settings, and **Settings → About** opens the update in SideStore or AltStore. Or download `Hum.ipa` from the
[releases](https://github.com/RTensorLabs/Hum/releases) on the iPhone and add it with **+** in My Apps.

### If you are testing

Please try these and say which ones fail:

1. Play a song, lock the iPhone, and wait for the next song to start.
2. Pause, skip and move through a song from the lock screen and Control Center.
3. Take a phone call while a song plays, then hang up.
4. Unplug or disconnect headphones: the music should stop.
5. Sign in to YouTube Music and to Spotify, then open your playlists.
6. Import a few songs from Files.
7. Look for anything cut off at the top or bottom of the screen.

## Our goals

1. **Help you discover music.** Let you choose YouTube Music or Spotify for
   recommendations, albums, playlists and the songs that come next.
2. **Choose a suitable audio source.** Find the same recording among your files
   and connected playback sources, checking the artist, title, duration and edition.
3. **Aim for the best available quality.** Prefer a matching surround recording
   when available, then suitable lossless audio. Actual availability depends on
   the recording, provider, account, device and working integration.
4. **Use the original Downmix Renderer inside the app.** Keep stereo unchanged
   and process supported multichannel input through DMR, with Original/Processed
   comparison. DMR’s rendered output is stereo; multichannel describes its input.
5. **Keep everyday listening simple and fast.** Prioritise reliable Play/Pause,
   seeking, skipping, queue behaviour, imports and responsive scrolling.

Recommendation choice and audio source are independent. A Spotify recommendation
can play from a matching local file, connected provider or YouTube. Its catalogue
entry alone does not establish lossless or Dolby Atmos playback.

## How our goals compare with other apps

These are simple descriptions of each app’s focus. Many goals overlap; the table
does not claim that a feature belongs exclusively to one app or that Hum has
already completed all of its goals. Some code and the package name (`labs.rtensor.music`)
still say “Music”; it is the same app.

| App | Main goal in simple words |
| --- | --- |
| [Crates](https://crates.app/features/) | Bring your music collections together and organise them with tags, ratings, smart collections and device sync. |
| [Spotify](https://www.spotify.com/) | Help you discover and listen to its catalogue through personalised recommendations and playlists. |
| [YouTube Music](https://music.youtube.com/) | Help you discover and listen to music from YouTube’s catalogue, including official songs, live performances and covers. |
| [Apple Music](https://www.apple.com/apple-music/) | Offer a subscription music catalogue, including lossless and Dolby Atmos listening in supported setups. |
| [Spotube](https://github.com/team-spotube/spotube) | Let users combine music metadata, playlists and audio sources through plugins on desktop and mobile. |
| [Tryptify](https://github.com/tryptz/Tryptify) | Offer Android hi-fi listening with multiple sources, detailed DSP/EQ controls and visual feedback. |
| **Hum — this app** | **Combine a choice of discovery services with the best available matching audio and the original DMR, inside a simple Android listening app.** |

For Hum, the practical priorities are correct recording matches, clear audio
quality information, reliable surround processing and smooth everyday playback.
A combined library is part of that experience. The current UI can stay while
those features improve.

## Playlist imports

[Playlist imports and Spotify sign-in handoff](PLAYLIST_IMPORTS.md) describes the
supported import formats, history-sync limits and remaining local validation. Import
from a file or from a whole folder of playlists.

## Quick guide

1. **Install or update.** Get `Hum.apk` from the newest Android release in [releases](https://github.com/RTensorLabs/Hum/releases).
   Existing installations can use **Settings → About → Check updates**.
2. **Choose recommendations.** Open **Settings → Playback → Recommendation source**.
   YouTube Music is the default. Selecting Spotify starts its sign-in; the choice
   is saved after verification. See the [Spotify guide](SPOTIFY_RECOMMENDATIONS.md).
3. **Search and explore.** Home contains the full provider recommendation feed
   and YouTube mood filters. Keep scrolling to load the next available page.
   **Explore → For you** holds last played, recent listening and personal highlights.
   **Discover** shows provider discovery shelves and can use genuine already-loaded
   Home shelves when the separate Explore request is empty or fails. No categories
   or music are invented to fill a tab.
   Each page keeps its position when opening and leaving the player.
   Search uses YouTube and offers suggestions as you type.
4. **Add your files or playback sources.** Use **Settings → Sources → Import audio**
   for files, a folder or several folders, and **Export downloads** to copy your
   downloaded songs to a folder. **Library → Playlists → Import playlist** reads a
   playlist file or a whole folder of them. **Playback sources** contains provider and personal-server
   connections. Supported files can be stereo, lossless or multichannel.
5. **Compare multichannel playback.** For supported input, the player offers
   **Original** and **Processed**. Stereo plays unchanged. The channel monitor
   appears only after enabling **Settings → About → Developer options**.
6. **Keep control of your queue.** Hold a song or tap its **⋮** menu for Play next,
   Add to queue, Start radio, sharing and playlist actions. Explicit additions go
   ahead of generated radio without restarting the playing song. Individual songs can start provider radio;
   albums, playlists and Play all preserve their explicit order. Changing the
   recommendation source preserves the current song, position and manual queue,
   replacing only future automatically generated tracks.
7. **Make playlists.** Open **Library → Playlists**, create one from a song's menu,
   or use **Save queue as playlist** in Up next. New online-song playlists default
   to private YouTube Music sync and require the connected YouTube account. You
   can choose a device-only playlist instead. Add, rename, remove a song or delete
   a playlist; account changes are reported only after YouTube confirms them.
   Local audio stays in device playlists and is never uploaded. Playlist details
   load in pages: **Load more songs** extends them; **Play loaded songs** plays what
   has loaded. Lists longer than 100 songs play through to the end.

**Saved in Hum and YouTube likes are separate.** The heart saves a recording
inside Hum. For account likes, use **Like on YouTube Music**, **Dislike on
YouTube Music** or **Remove YouTube rating** in the song menu. Device playlists
are not automatically uploaded when you connect an account.

## What is ready and what is still a goal?

| Area | Current position |
| --- | --- |
| Android player, Saved, history and local imports | Implemented, with automated regression coverage. |
| Song menus, search suggestions and playlists | Implemented with fixture and Android host tests. YouTube playlist writes and ratings still need a signed-in device check. |
| YouTube Music recommendations | Implemented, with provider radio rather than history copied into Up next. |
| Spotify recommendations and collections | Experimental metadata integration. Public catalogue requests and browser tests pass; signed-in personalisation and phone performance still need verification. |
| Local multichannel audio and DMR | Integrated. Host tests cover the real decoder/renderer path, stereo bypass and comparison switching. |
| Apple Music and TIDAL account playback | Experimental. Live account access and delivered audio quality still need device validation. |
| Qobuz and personal music libraries | Available through configured playback-source connections. |
| Android Auto | Home, Saved and Recent (hidden while history is off), search and playback controls in the car, with automated regression coverage. Not yet checked on a car or the Desktop Head Unit. Songs chosen in the car are added to Hum’s history only while the app is open on the phone. |
| Consistent lossless/multichannel playback across providers | A goal being validated, dependent on available matching recordings and working provider access. |

The player separates the **audio provider** from its format: Apple Music AAC,
ALAC/FLAC lossless, supported surround audio, or a YouTube fallback. A Spotify
recommendation can therefore play from Apple Music without changing its discovery
identity. The provider name updates if playback falls back.

The player describes the format actually received. Stereo lossless remains
stereo. Supported E-AC-3/JOC decoding currently supplies its standard 5.1/7.1
surround bed to DMR; this does not recover the full Atmos object scene. Discovery
metadata, a successful sign-in or an album badge does not prove the audio format.
See [verification and current limits](VERIFICATION.md).

Home holds the full provider feed. Explore separates personal listening from
discovery shelves. Android Auto shares the
phone's playback engine, library and provider routing. See
[verification and current limits](VERIFICATION.md).

[Shareable layout review](https://music-layout-review.chalkybongo1.chatgpt.site):
smaller Home covers and three player options. This is a design prototype; it
does not play audio or change the Android app’s current player layout.

## Architecture

Hum has three main paths: **discover a recording**, **choose its audio source**,
and **decode/render it inside the Android app**. The diagrams describe the current
implementation; experimental adapters and unfinished integrations are labelled.

### App and playback control

```mermaid
flowchart TB
    UI["Compose interface<br/>Home / Explore / Library<br/>Player / Settings"]
    VM["MusicViewModel<br/>Screen state and queue actions"]
    UI <-->|"Actions / state"| VM
    VM <--> STORE["Local library and settings<br/>Saved songs / history / files / device playlists"]
    UI -->|"Hold song / menu"| ACTIONS["Song actions<br/>Play next / add queue / playlists / ratings"]
    ACTIONS --> VM
    VM <--> LISTS["YouTube playlists<br/>Private create / add / exact-occurrence remove / rename / delete"]
    LISTS <--> ENGINE
    VM <--> YT["YouTube data layer<br/>Catalogue and stream URLs"]
    SERVICE --> RADIO["RadioQueue<br/>Rest of long lists / recommendations"]
    VM -->|"Rest of a long list"| RADIO
    VM <--> RECS["Recommendation source<br/>YouTube Music / Spotify"]
    RADIO -->|"Song radio"| RECS
    RECS --> YT
    RECS <--> SPOTIFY["Spotify discovery<br/>Home / radio / albums / playlists"]
    SPOTIFY --> MATCH["Lazy recording match<br/>Title / artist / duration / edition"]
    MATCH --> SELECT
    RADIO -->|"Append songs"| SERVICE
    YT <--> ENGINE["YouTube client<br/>Catalogue and stream requests"]
    ENGINE <--> CLOUD["YouTube / YouTube Music"]
    VM <-->|"Commands / player events"| CONTROL["MediaController"]
    CONTROL <--> SERVICE["Playback service<br/>MediaLibrarySession and notification"]
    CAR["Android Auto / voice search"] <-->|"Browse / search / controls"| SERVICE
    SERVICE <--> CARLIB["CarLibrary<br/>Resolve current library IDs"]
    CARLIB <--> STORE
    SERVICE --> SELECT["Source routing<br/>Match / rank / pin a recording"]
    STORE -->|"Imported files"| SELECT
    YT -->|"YouTube fallback"| SELECT
    SOURCES["Connected playback sources<br/>TIDAL account: experimental<br/>Provider servers / addons"] --> SELECT
    SELECT --> PLAYER["Media3 ExoPlayer<br/>Buffer / seek / stream cache"]
    PLAYER --> AUDIO["Decode and PCM rendering<br/>See audio flow below"]
    AUDIO --> OUTPUT["Android audio output<br/>Phone / wired / Bluetooth / USB"]
```

The user chooses **YouTube Music or Spotify** under Settings → Playback →
Recommendation source. Spotify supplies discovery metadata and playlist entries;
audio continues through Hum’s existing playback sources. Its account connection
and personalised results still need device validation.

The ViewModel uses local listening history only to choose seeds for Mixed for you.
YouTube candidates retain the existing on-device ranking; Spotify pools retain
provider order. Up next comes from the selected provider through `RadioQueue`, which runs in the playback service, preserving provider order
and excluding already-queued songs. Individual selections seed radio; explicit
albums/playlists and Play all keep their lists. History is not an autoplay pool. Play next and Add to queue keep manual choices
ahead of the generated tail. Moving to a manually chosen song reseeds radio;
late results for the previous seed cannot replace it.
The catalogue item keeps its YouTube or Spotify discovery identity, artwork
and history when another source supplies the audio. Matching checks title, artist, duration and edition.
Available candidates rank **JOC first → discrete lossless multichannel → lossless
stereo by sample rate/bit depth**, with local files competing against connected
sources. An explicitly imported local track plays its own file directly.

Source selection happens before the physical MediaSource is created. Seeks retain
that source and encoding. A failed or contradictory provider format triggers a
bounded fallback through a new source at the current position. Rendition rejection
is independent of rotating URLs; byte-cache reuse across changing paths requires
an explicit immutable-file identity. Adaptive streams keep their representation
pinned and bypass the progressive-file cache.

**ExoPlayer plays the audio.** Provider requests and source selection run off the UI/audio
threads. Software decoding uses a worker; PCM rendering runs in Media3's audio
path. Player events and `AudioPipeline` reports update the UI, while a separate
position StateFlow updates the timelines without rebuilding the whole screen.
The expandable channel monitor has its own level StateFlow; metering is disabled
when collapsed, paused or outside the foreground.

### Audio signal flow

```mermaid
flowchart TB
    INPUT["Selected file or stream"] --> DEMUX["Media3 demux / manifest parsing<br/>Actual encoded audio format"]
    DEMUX -->|"ALAC / AC-3 / E-AC-3 / JOC<br/>Standard decoder"| FFMPEG["FFmpeg decoder<br/>24-bit ALAC or original 5.1/7.1 bed"]
    DEMUX -->|"Other supported codecs<br/>Platform fallback"| PLATFORM["Android / Media3 decoder"]
    PCM["Decoded PCM<br/>Original channel-layout information"]
    FFMPEG --> PCM
    PLATFORM --> PCM
    PCM --> CHANNELS{"PCM route?"}

    CHANNELS -->|"Mono or stereo"| BYPASS["Unchanged PCM<br/>No app DSP or resampling"]
    CHANNELS -->|"Known multichannel layout<br/>DMR available"| ADAPT["DownmixAudioSink<br/>Float + rate adapter"]
    CHANNELS -->|"Unsupported processing<br/>or unknown layout"| ORIGINAL["Android delegate<br/>Original PCM if supported"]
    ADAPT --> MODE{"Mode?"}
    MODE -->|"Original"| FRONT["DMR comparison<br/>Front L/R only<br/>Shared gain and delay"]
    MODE -->|"Processed"| DMR["Private DMR<br/>Speaker downmix"]
    FRONT --> STEREO["Two-channel rendered PCM"]
    DMR --> STEREO
    STEREO --> SINK["DefaultAudioSink<br/>Android AudioTrack"]
    BYPASS --> SINK
    ORIGINAL -->|"If supported"| SINK
    PCM -.->|"Input levels"| METER["Read-only PCM meters<br/>Absolute RMS / peak dBFS"]
    STEREO -.->|"Rendered levels"| METER
    BYPASS -.->|"Unchanged levels"| METER
    METER -->|"Approx. 20 Hz / panel open"| PANEL["Player channel monitor<br/>Actual source positions + output"]
    SINK --> DEVICE["Active Android output device"]
```

The adapter converts known multichannel **44.1/88.2/176.4 kHz → 48/96/192 kHz**
for the core. Stereo bypasses that conversion. Hum uses unity preamp for the surround path, retaining the original core's peak
limiter instead of the previous fixed −14 dB cut. Stereo bytes remain unchanged.
Original and Processed share the
stream lifecycle and switch with a fade, without loading another recording.
The private adapter explicitly disables synthetic upmixing. The standard decoder
feeds its original 5.1/7.1 bed to DMR; no invented side, rear or height speakers,
HRIR convolution or app binaural stage is added.

The private DMR is bundled into integrated APKs through JNI; there is no separate
DSP app to install. Its implementation and coefficients stay outside this public
repository. **Multichannel here describes the decoded input:** processed output is two-channel PCM. Physical output routing remains Android's
responsibility. Android's mixer/hardware may convert
audio, so stereo bypass does not establish system-wide bit-perfect output.

Unsupported layouts use the Android delegate only when it accepts the format.
Other failures are classified by decoder, layout, DSP or output stage and reported
back to the player.

Hum uses FFmpeg's standard E-AC-3/JOC surround-bed decode. The experimental
scene decoder is not registered or packaged, and its setting is removed.
[PCM/DSP integration](dsp/README.md) and [provider status](PROVIDER_PLAYBACK_STATUS.md)
describe the current route. Decoder research remains in its standalone module.

See [recommendation setup and test boundaries](SPOTIFY_RECOMMENDATIONS.md).

### Accounts, storage and updates

Accounts connect in the app. Session credentials are encrypted using Android
KeyStore, while preferences, Saved and listening history remain on the device.
Account authorization is kept separate from requests to audio/CDN hosts.

Apple Music and TIDAL account playback remain experimental. Their availability,
account access and delivered quality require testing on supported devices. Qobuz
and personal-library playback use configured source connections. These options
do not establish that every recording is available in lossless or multichannel.

### Provider playback at a glance

```mermaid
flowchart TB
    SETTINGS["Settings / Playback sources"] --> ACCOUNT["Connect an account or library"]
    ACCOUNT --> MATCH["Find the same recording<br/>Artist / title / duration / edition"]
    MATCH --> AVAILABLE{"Matching audio available?"}
    AVAILABLE -->|"Yes"| FORMAT["Select a rendition<br/>Check its actual audio format"]
    AVAILABLE -->|"No"| FALLBACK["Try another configured source<br/>or report no verified match"]
    FORMAT --> DECODE["Decode inside Hum"]
    DECODE --> ROUTE{"Decoded channels?"}
    ROUTE -->|"Mono / stereo"| STEREO["Unchanged audio"]
    ROUTE -->|"Supported multichannel"| DMR["Original DMR<br/>Original / Processed comparison"]
    STEREO --> OUT["Android audio output"]
    DMR --> OUT
```

Source matching and format checks protect against playing a different edition
or presenting a stereo stream as multichannel. Provider availability and real
account playback remain subject to the validation limits above.

```mermaid
flowchart LR
    RELEASE["GitHub release<br/>APK + checksums"] --> UPDATE["GitHubUpdater<br/>Size + SHA-256"]
    UPDATE --> IDENTITY["Verify app ID<br/>Version + signature"]
    IDENTITY --> INSTALL["Android installer<br/>User confirms"]
    INSTALL --> APP["Hum updated<br/>App data retained"]
```

Updates require the same package and signing certificate and a newer version
code. The Android installer asks the user to confirm installation.

### Code map

| Component | Responsibility |
| --- | --- |
| [MainActivity](app/src/main/java/labs/rtensor/music/MainActivity.kt), [UI](app/src/main/java/labs/rtensor/music/ui/) | Compose screens, system account/file pickers and playback controls. |
| [MusicViewModel](app/src/main/java/labs/rtensor/music/MusicViewModel.kt) | Observable state, catalogue requests, queue commands, history, radio and the independent progress clock. |
| [YouTubeRuntime](app/src/main/java/labs/rtensor/music/data/YouTubeRuntime.kt), [youtube-engine](youtube-engine/) | YouTube catalogue, account state and audio-stream resolution. |
| [Auth](app/src/main/java/labs/rtensor/music/auth/), [YouTubeLoginActivity](app/src/main/java/labs/rtensor/music/YouTubeLoginActivity.kt) | Google/YouTube account connection and sign-in screens. |
| [Playback](app/src/main/java/labs/rtensor/music/playback/) | MediaSession/ExoPlayer, source factories, cache/range handling, fallback, background playback and notification. |
| [Playback sources](app/src/main/java/labs/rtensor/music/sources/) | TIDAL account adapter, server/addon connectors, manifest validation, matching, ranking and rendition/file identities. |
| [Spotify catalogue](app/src/main/java/labs/rtensor/music/spotify/), [browser bridge](app/src/main/assets/spotify/catalogue.js) | Spotify discovery, recommendation feed/radio, paged albums/playlists and lazy recording matching. |
| [RadioQueue](app/src/main/java/labs/rtensor/music/playback/RadioQueue.kt) | Provider-supplied Up next, cancellation of stale requests, duplicate exclusion, and retry status. |
| [Local data](app/src/main/java/labs/rtensor/music/data/) | Library/history, imported master matching, account storage, metadata and on-device recommendation helpers. |
| [decoder-ffmpeg](decoder-ffmpeg/) | Software ALAC and standard AC-3/E-AC-3 surround-bed decoding before the PCM sink. |
| [decoder-openjoc](decoder-openjoc/) | Standalone experimental reconstruction research; excluded from Hum. |
| [dsp](dsp/) | PCM/rate/layout adapter, original private DMR JNI boundary, Original/Processed comparison and diagnostics. |
| [Updates](app/src/main/java/labs/rtensor/music/updates/) | GitHub release discovery and verified in-place APK updates. |

## Current release

[Hum 0.4.0 beta 24](https://github.com/RTensorLabs/Hum/releases/tag/v0.4.0-beta.24) is the
latest Android preview. See [CHANGELOG.md](CHANGELOG.md) for what changed in every beta,
and [verification](VERIFICATION.md) for test results and current limits. Each release has
its notes and a `SHA256SUMS` file; recent ones also attach the decoder source.

## Build

Use JDK 17+, Android SDK 35/build tools 35.0.0. Android 9+ (API 28) and a recent
Android System WebView (Chrome 100 or newer) are required. Support is device-independent; integrated
native builds currently include ARM64, 32-bit ARM and x86-64. Decoder and output capabilities
are checked at runtime rather than assumed from a phone brand. The app builds in
Android Studio using the committed client bundles:

```sh
./gradlew :app:assembleDebug :app:testDebugUnitTest
```

The APK is `app/build/outputs/apk/debug/app-debug.apk`. Gradle checks the source and
bundle digests. After editing the JavaScript client, rebuild its bundles first:

```sh
npm ci --prefix youtube-engine
npm run build --prefix youtube-engine
npm test --prefix youtube-engine
BROWSER_EXECUTABLE=/usr/bin/chromium npm run test:browser --prefix youtube-engine
```

Native screenshots are generated in `app/build/reports/screenshots/`. Screenshot
recordings and browser responses are test fixtures, excluded from the product feed.

## Releases and OTA signing

**Settings → About → Check updates** checks published GitHub releases, including
previews. It verifies the download size, SHA-256, package name, higher versionCode and installed
signing certificate before opening Android's installer. Android permission and
installation confirmation remain required. Updates never install silently.

Releases carry `Hum.apk` and a `SHA256SUMS` asset naming that exact APK (older
releases used `music-release.apk` or `music-debug.apk`, which the updater still
accepts; each release also attaches a `music-release.apk` copy so earlier betas can update). Tags use semantic versions and Android versionCode must
increase. Drafts and older builds are ignored.

**Coming from an older beta?**

- **Beta 7 or earlier:** Hum changed its signing key in beta 8, so these cannot update. Uninstall
  Hum once, then install the latest release. Uninstalling removes Hum’s settings and
  library, so export anything you want to keep first.
- **Beta 9 to 11:** these never see updates. Install the latest release once by hand.
- **Beta 8, or 12 and later:** update inside the app.

Future builds must use the same private signing key. Back it up privately; no key,
password, account cookie, token or local SDK configuration belongs in this public
repository. Checksums supplement Android's certificate validation.

## DSP

DSP is optional. `playback/AudioPipeline.kt` selects the Android sink wrapper when
the separate private native artifact is supplied. The `dsp` module contains its
public interfaces, JNI owner, speaker mapping and Media3 adapter. The private
Downmix Renderer source and coefficients remain outside this repository. Ordinary
source builds retain the normal audio path; stereo bypasses the renderer even in
DSP-enabled builds. See [the DSP module](dsp/README.md).

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

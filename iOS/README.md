# Hum for iPhone

Version 0.1.1, iOS 17 or later. UIKit around one web view, sharing the Mac app's player, account code and
page logic, and Android's YouTube Music engine and Spotify catalogue.

**This has not run on a real iPhone yet.** It is built with Xcode 27.3 and was tried in the iOS 27.3 simulator,
on an iPhone 17 and an iPhone SE. The simulator does not draw the lock screen's buttons, for any app, but they work.

## Put it on an iPhone

[INSTALL.md](INSTALL.md) is the guide for people who want to use Hum. The file they install comes from
`./iOS/build-ipa.sh`, which makes `iOS/build/ipa/Hum.ipa`. It needs Xcode, but no account: SideStore, AltStore
or iloader signs the app with the person's own Apple ID. `sidestore.json` is the source SideStore and AltStore
read; list each release in it, newest first.

## Run it from Xcode

1. In Xcode, Settings > Accounts, add your Apple ID.
2. Open `iOS/Hum.xcodeproj`. Select the Hum project, the Hum target, then Signing & Capabilities. Keep
   "Automatically manage signing" on and choose your team; a free Apple ID appears as "(Personal Team)".
   If Xcode says the bundle identifier is taken, change `com.rtensorlabs.hum.ios` to one of your own.
3. Connect the iPhone by cable, unlock it and tap Trust. Choose it in Xcode's device menu.
4. Press Run. The first time, the iPhone asks for Developer Mode: turn it on in Settings > Privacy &
   Security > Developer Mode and restart, then press Run again.
5. With a free Apple ID, also allow the app once in Settings > General > VPN & Device Management.
   Such a build stops opening after seven days; run it from Xcode again to renew it.

Check first on the phone: the safe areas at both ends, playback with the screen locked, the lock-screen
controls, moving to the next song while locked, a phone call, unplugging headphones, and both sign-ins
(also with the Spotify and YouTube apps installed).

## Try it on a Mac without Xcode

    ./iOS/build-catalyst.sh
    open "iOS/build/Hum Phone.app"

This needs only the Command Line Tools. The app has its own bundle id, `com.rtensorlabs.hum.ios.catalyst`, so
its sign-ins and library are separate from Hum for Mac. Start the executable inside it with these to test:

- `HUM_SIZE=375x667`: window size in points (390x844 otherwise).
- `HUM_SAFE_AREA=27,34`: extra space at the top and bottom, as an iPhone has. The Mac title bar already adds 32 at the top.
- `HUM_DRIVE=<folder>`: runs `<folder>/in.js` in the page and writes the result to `<folder>/out.json`.
  `Sources/CatalystPreview.swift` lists the first-line commands for importing, interruptions and unplugging.

## What is where

- `Sources/`: the app, its audio session, and `Platform.swift`, the iPhone's version of what the shared code
  asks of the system (Files picker, sign-in sheet, links).
- `Web/`: the phone page. `Phone.js` loads after the Mac's `Hum.js` and `Providers.js` and replaces the
  functions that draw the window. `Phone.css` uses the Mac's colours from `Tokens.css`.
- `shared-sources.txt`: the Swift files used straight from `macOS/Sources`. `project.yml` lists the same files.
- `assemble-web.sh`: puts the page, the shared scripts, `engine/` and `spotify/` into the app. The Catalyst
  build and the Xcode project both run it, so nothing is copied into this folder.
- `project.yml`: the source of `Hum.xcodeproj`. After adding a file, run `xcodegen generate` in `iOS/`.

A change to a shared file affects both apps: build both. `node --test macOS/test/page.test.mjs` checks the
Mac page's logic, and the same with `HUM_PAGE=phone` checks the iPhone page.

## Not ported

- Apple Music hi-res playback. It needs MusicKit set up for the app's identifier in a paid developer account.
- The private surround renderer. Multichannel files use the built-in downmix.
- iPad and landscape layouts, widgets and CarPlay.

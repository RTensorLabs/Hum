# Install Hum on an iPhone

Hum is not in the App Store. You install it with your own free Apple ID, using one of the free tools below.

**This is a test version. It has run in Apple's iPhone simulator, but not on a real iPhone yet.** Please
[report what goes wrong](https://github.com/RTensorLabs/Hum/issues), with your iPhone model and iOS version.

## Conditions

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

## Which way?

| | Renewing | Computer |
| --- | --- | --- |
| **A. iloader** | By cable, every 7 days | Every time |
| **B. SideStore** | On the iPhone | For the first setup, and sometimes after an iOS update |
| **C. AltStore Classic** | By itself, on the same Wi-Fi as your computer | On, with AltServer running |

To try Hum once, choose A. To keep it, choose B or C. B has more steps, and changed in December 2026: Apple
removed LocalDevVPN, the app SideStore used until then, from the App Store. If B does not work for you, use C.

## Every way starts like this

1. **Windows only:** install iTunes [from Apple](https://www.apple.com/itunes/download/win64) for A and B. For C,
   follow AltStore's guide.
2. Connect the iPhone by cable, unlock it and tap **Trust**.
3. After the first app is installed, on the iPhone:
   - Settings > General > VPN & Device Management: tap your Apple ID, then **Trust**.
   - Settings > Privacy & Security > **Developer Mode**: turn it on. The iPhone restarts.

## A. iloader

1. Install iloader: [Mac](https://github.com/nab138/iloader/releases/latest/download/iloader-darwin-universal.dmg)
   or [Windows](https://github.com/nab138/iloader/releases/latest/download/iloader-windows-x64.msi).
2. Download `Hum.ipa` from the [releases](https://github.com/RTensorLabs/Hum/releases).
3. In iloader, sign in with your Apple ID, choose your iPhone, then **Import IPA** and `Hum.ipa`.

Do step 3 again within 7 days to renew it, or to install a new version.

## B. SideStore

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

## C. AltStore Classic

1. Follow AltStore's guide for [Mac](https://faq.altstore.io/altstore-classic/how-to-install-altstore-macos) or
   [Windows](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows).
2. Let AltServer start with the computer. AltStore renews its apps when the iPhone is on the same Wi-Fi.
3. Add Hum, as below.

## Add Hum to SideStore or AltStore

Open this address in Safari on the iPhone, for SideStore or for AltStore:

    sidestore://source?url=https://raw.githubusercontent.com/RTensorLabs/Hum/ios/iOS/sidestore.json
    altstore://source?url=https://raw.githubusercontent.com/RTensorLabs/Hum/ios/iOS/sidestore.json

Then install Hum from the source. New versions appear there as updates. From version 0.1.2 Hum also tells
you about them itself: a dot appears on Settings, and **Settings → About** opens the update in SideStore or AltStore. Or download `Hum.ipa` from the
[releases](https://github.com/RTensorLabs/Hum/releases) on the iPhone and add it with **+** in My Apps.

## If you are testing

Please try these and say which ones fail:

1. Play a song, lock the iPhone, and wait for the next song to start.
2. Pause, skip and move through a song from the lock screen and Control Center.
3. Take a phone call while a song plays, then hang up.
4. Unplug or disconnect headphones: the music should stop.
5. Sign in to YouTube Music and to Spotify, then open your playlists.
6. Import a few songs from Files.
7. Look for anything cut off at the top or bottom of the screen.

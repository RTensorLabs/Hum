# Changelog

All notable changes to Hum. Newest first. Every release adds an entry here and uses the same text as its GitHub release notes.

## 0.4.0-beta.26 (versionCode 70)

### Fixed
- When YouTube refuses a download, Hum now tries its other ways of getting the song, as it does when playing.
- Songs without a picture of their own no longer show black bars above and below the video’s picture.

## 0.4.0-beta.25 (versionCode 69)

### Fixed
- When a YouTube song stops with a loading error, Hum now tries again by itself and carries on from the same place. The error shows only if three tries fail.
- Songs in an album show the album cover and artist when they have none of their own. Other YouTube songs without a picture show the video’s.

## 0.4.0-beta.24 (versionCode 68)

### Fixed
- When YouTube refuses a song every usual way, Hum now tries its verified way too. That one was skipped, and could not have worked.
- If that fails as well, the message says what to do, and Copy details lists what YouTube refused.
- A playlist moves on past a song YouTube refuses.

### Known
- The verified way needs Google to approve the phone. Where it does not, signing in to YouTube in Settings may help.

## 0.4.0-beta.23 (versionCode 67)

### Fixed
- Library > Playlists shows your Spotify playlists, next to the phone’s and YouTube Music’s. Tap one to open it.
- Spotify playlists and albums are listed newest first. They used to follow what was played last, which hid new ones.
- The Playlists page asks for a new list each time you open it or come back to Hum.

## 0.4.0-beta.22 (versionCode 66)

### Fixed
- Music goes on after the app is swiped away: playlists longer than 100 songs play to the end, and radio keeps adding songs.
- Spotify songs find their YouTube recording by rules that work for any song: title, artists, version, film, language and length. Classical pieces match however each service writes the title.
- Hum no longer plays another remix, concert, part or performer than the one you chose.
- When YouTube refuses a recording, Hum looks for another one, and a song nobody can play is skipped.
- Spotify: recommendations no longer get stuck, and pull to refresh asks Spotify again.
- Spotify: search shows an artist’s newest songs, and playlists.
- Playlists longer than 100 songs open whole, and Retry loads the page that was missed.
- The player shares the spare height on tall phones, with no gap at the bottom.
- Imported files you remove no longer play from a list that was waiting.
- Interrupted downloads are cleaned up.

### Security
- Hum’s data is left out of backups and transfers to a new phone, and logs no longer name what you play.

### Known
- YouTube does not play some recordings to signed-out players, children’s songs among them. Hum says so, or skips them in a queue.

## 0.4.0-beta.21 (versionCode 65)

### Fixed
- Spotify: Home, liked songs, playlists, albums, radio and search load again after signing in. Spotify changed its web player and Hum could no longer read it.
- Spotify: every song in an album shows the album’s cover.
- The player’s colour runs to the top of the screen in your palette, with no band of a different colour behind “Now playing”.
- The Up next card no longer collapses on short phones.
- Cards show their edges in light mode: Settings groups, History tiles and the recap were the colour of the page.
- The Cobalt, Moss and Oxblood accents are readable in dark mode.
- The History tiles show “this week” in full, and one minute reads “1 minute”.
- Cancelling a download stops it, and downloading the same song again works.
- After 100 songs have played, autoplay continues and songs can still be added to the queue.
- History no longer crashes when two days share a label, and “Yesterday” is the day before today.
- Playlist files: a “%” in a file name is read as written, a name in a playlist means the file beside it first, and an XSPF playlist with markup inside a title imports.
- Changing or clearing the lossless folder keeps saved songs from that folder playable.
- Rows that scroll sideways on Home and Explore run to the edge of the screen instead of stopping at the margin.
- The Library tabs fit at large text sizes: “Downloads” no longer touches the edge or clips.
- The mini player shows the song’s cover.

### Security
- Another app on the phone can no longer pose as Hum to control playback or read the library.
- A crafted CSV playlist can no longer tie up an import for minutes.

### Known
- Dragging a song in Up next does not scroll the list; to move it a long way, use “Play next” in its menu.
- The recap counts your latest 2,000 plays.
- Apple Music account playback is not available on 32-bit phones; Hum says so instead of failing.
- Apple Music account playback is experimental and was built for Android 11 and newer; on Android 9 or 10 it may not start.
- A playlist in the search results shows its author, not its song count: YouTube does not send the count with search results.
- Connecting YouTube Music after choosing a Google account still opens Google’s sign-in page: Google does not let other apps reuse the phone’s Google login.
- Spotify accounts made with Google, Apple or Facebook cannot use those buttons inside Hum: sign in with the account’s email or phone number.

## 0.4.0-beta.20 (versionCode 64)

### New
- Eight more palettes from Hum for Mac, chosen in Settings → Appearance: Rosewater Refined, Whisky & Brass, Tidewater, Marquee, Newsprint, Velvet Booth, Forest Radio and Clay, each in dark and light. The new “Palette” accent follows the one you pick.
- Up next can be reordered: drag a song by its handle, or swipe it left to remove it. “Play next” on a queued song moves it to the front.
- Shuffle and Repeat (the queue, or one song) beside the player’s buttons.
- Your recap: minutes, top songs and top artists for 7 days, 30 days, this year or all time, made on your phone and shared as a picture. Find it in Settings → About or in Library → History.
- Send feedback, in Settings → About. You choose the app and who receives it. The message carries the Hum version, phone model, Android version and a random Hum ID, all shown before you send. Hum sends nothing by itself.

### Changed
- One “Up next” card under the player’s buttons replaces the old card and button, and the cover is a little larger.
- Speed dial on Home shows six picks at once.

### Known
- Dragging a song in Up next does not scroll the list; to move it a long way, use “Play next” in its menu.
- The recap counts your latest 2,000 plays.
- Apple Music account playback is not available on 32-bit phones; Hum says so instead of failing.
- Apple Music account playback is experimental and was built for Android 11 and newer; on Android 9 or 10 it may not start.
- A playlist in the search results shows its author, not its song count: YouTube does not send the count with search results.
- Connecting YouTube Music after choosing a Google account still opens Google’s sign-in page: Google does not let other apps reuse the phone’s Google login.
- Spotify accounts made with Google, Apple or Facebook cannot use those buttons inside Hum: sign in with the account’s email or phone number.

## 0.4.0-beta.19 (versionCode 63)

### Fixed
- Home loads again on accounts where YouTube has added its new “Speed dial” row. Hum could not read that row and showed none of Home. The songs, albums and playlists in Speed dial now appear, with the category chips.

### New
- Hum’s look has new colours: Black Cherry when dark and Rosewater when light.
- More accent colours: Blue, Mint, Amber and Acid Green. The page no longer takes on a tint from the accent.

### Removed
- Lyrics and lyric translation. They were found for too few songs and often did not match the one playing. The switch above the seek bar now opens Up next, and the card under the cover shows the next song.

### Known
- Apple Music account playback is not available on 32-bit phones; Hum says so instead of failing.
- Apple Music account playback is experimental and was built for Android 11 and newer; on Android 9 or 10 it may not start.
- A playlist in the search results shows its author, not its song count: YouTube does not send the count with search results.
- Connecting YouTube Music after choosing a Google account still opens Google’s sign-in page: Google does not let other apps reuse the phone’s Google login.
- Spotify accounts made with Google, Apple or Facebook cannot use those buttons inside Hum: sign in with the account’s email or phone number.

## 0.4.0-beta.18 (versionCode 62)

### Fixed
- Synced lyrics, with the line highlighted as the song plays, are found for many more songs. YouTube uploads often carry the artist and video words in the title, such as "ARJN x KDS - KALYANI [ Official Lyrical Video ]" or "Arabic Kuthu - Video Song | Beast". Hum now finds the song name inside such titles and searches for it with the artist the title names.
- A different song by the same artist is never shown as the lyrics; the song name has to match, and the length picks the right version.

### Known
- A title that joins the film name onto the song name without a separator, such as "Tum Hi Ho Aashiqui 2 Full Video Song HD", may still show plain lyrics only.
- Apple Music account playback is not available on 32-bit phones; Hum says so instead of failing.
- Apple Music account playback is experimental and was built for Android 11 and newer; on Android 9 or 10 it may not start.
- A playlist in the search results shows its author, not its song count: YouTube does not send the count with search results.
- The background changes in one step when you change song or accent; it does not fade.
- Connecting YouTube Music after choosing a Google account still opens Google’s sign-in page: Google does not let other apps reuse the phone’s Google login.

## 0.4.0-beta.17 (versionCode 61)

### New
- The player has a Lyrics | Up next switch just above the seek bar, where your thumb already is. Tap a side to open it; tap it again, press Back or swipe down to return to the big cover. Swiping up on the cover opens it too.
- Opening Lyrics or Up next shrinks the cover into a thumbnail beside the title, and it grows back when you close them.
- Under the big cover, a card shows the lyric line being sung now and the next one. Tap it to open Lyrics. Songs without synced lyrics show the next song instead.
- Settings is one scrolling page instead of tabs. Appearance and Playback come first, then Account, Sources, Privacy and About. The recommendation choice is now a large switch instead of small chips.

### Fixed
- The search bar is even on both sides: the back arrow sits inside the field, and the ✕ clears the words.
- Where a song plays from (for example YouTube) now sits beside the artist, instead of on its own line.

### Known
- Apple Music account playback is not available on 32-bit phones; Hum says so instead of failing.
- Apple Music account playback is experimental and was built for Android 11 and newer; on Android 9 or 10 it may not start.
- A playlist in the search results shows its author, not its song count: YouTube does not send the count with search results.
- The background changes in one step when you change song or accent; it does not fade.
- Connecting YouTube Music after choosing a Google account still opens Google’s sign-in page: Google does not let other apps reuse the phone’s Google login.

## 0.4.0-beta.16 (versionCode 60)

### Fixed
- Songs you play in Hum show up in your YouTube Music history and "Listen again" again. YouTube changed what it requires before it accepts a play, so Hum's reports were being refused without any message.
- Synced lyrics are found for more songs, such as Monica. A failed lookup is no longer remembered as "no synced lyrics": Hum retries, and also searches by the song's main title and lead artist when the full title doesn't match.
- Lyrics keep following the song after you scroll them. Before, they could stop following for the rest of the song.

### Known
- Apple Music account playback is not available on 32-bit phones; Hum says so instead of failing.
- Apple Music account playback is experimental and was built for Android 11 and newer; on Android 9 or 10 it may not start.
- A playlist in the search results shows its author, not its song count: YouTube does not send the count with search results.
- The background changes in one step when you change song or accent; it does not fade.
- Connecting YouTube Music after choosing a Google account still opens Google’s sign-in page: Google does not let other apps reuse the phone’s Google login.

## 0.4.0-beta.15 (versionCode 59)

### Fixed
- Hum now installs on 32-bit phones such as the Galaxy J8. Before, Android refused the install because the app held only 64-bit code. Playback, the sound renderer and the E-AC-3 / ALAC decoder are now built for 32-bit ARM as well.

### Known
- Apple Music account playback is not available on 32-bit phones; Hum says so instead of failing.
- Apple Music account playback is experimental and was built for Android 11 and newer; on Android 9 or 10 it may not start.
- On a 32-bit phone the 32-bit build has not been run on a real device yet; please report anything that fails.
- A playlist in the search results shows its author, not its song count: YouTube does not send the count with search results.
- The background changes in one step when you change song or accent; it does not fade.
- Connecting YouTube Music after choosing a Google account still opens Google’s sign-in page: Google does not let other apps reuse the phone’s Google login.

## 0.4.0-beta.14 (versionCode 58)

### Added
- Hum now installs on Android 9 and newer (it needed Android 11 before).

### Fixed
- On a phone whose Android System WebView is too old for the YouTube engine, the message now says so and names the version, instead of a general failure. Update the WebView in Google Play.

### Known
- Apple Music account playback is experimental and was built for Android 11 and newer; on Android 9 or 10 it may not start.
- A playlist in the search results shows its author, not its song count: YouTube does not send the count with search results.
- The background changes in one step when you change song or accent; it does not fade.
- Connecting YouTube Music after choosing a Google account still opens Google’s sign-in page: Google does not let other apps reuse the phone’s Google login.

## 0.4.0-beta.13 (versionCode 57)

### Added
- Search finds playlists. A row of playlist covers shows above the songs; tap one to open it like a playlist on Home.
- Recent searches. The search box lists what you searched for, newest first, like YouTube. Tap one to search again, tap the cross to remove it, or Clear all. While you type, matching recent searches come first. They are kept on this device only and stay off when Keep listening history is off.

### Fixed
- Going back from a playlist opened in search returns to the search results instead of closing the search.

### Known
- A playlist in the search results shows its author, not its song count: YouTube does not send the count with search results.
- The background changes in one step when you change song or accent; it does not fade.
- Connecting YouTube Music after choosing a Google account still opens Google’s sign-in page: Google does not let other apps reuse the phone’s Google login.

## 0.4.0-beta.12 (versionCode 56)

### Fixed
- Updates are found again. The repository was renamed to Hum, and GitHub then reported every release under the new name, which the updater refused as not ours. Beta 9 to 11 never showed an update because of this; install beta 12 once by hand and later releases arrive in the app again.

### Known
- The background changes in one step when you change song or accent; it does not fade.
- YouTube serves the best stereo stream (Opus, about 140 kbps) for the songs checked; no higher tier or surround audio was offered on the accounts tried.
- Connecting YouTube Music after choosing a Google account still opens Google’s sign-in page: Google does not let other apps reuse the phone’s Google login.

## 0.4.0-beta.11 (versionCode 55)

### Fixed
- With From the cover, a song whose cover could not be read no longer keeps the previous song's colour. Hum shows Berry until the cover loads, then takes the song's own colour.
- Settings → Appearance: the colour swatches no longer jump down when you choose From the cover.

### Changed
- YouTube playback picks the audio more carefully. It chooses the original-language track first (never a dub or an audio-description track, unless you ask for one), then the best encoding YouTube offers for it. Surround audio is only used when its speaker layout is known. When you are signed in, your account's routes are tried first and the guest routes remain the fallback. The chosen stream stays the same across seeks and refreshed links.

### Known
- The background changes in one step when you change song or accent; it does not fade.
- Whether YouTube serves higher-tier or surround audio for a given song has not been checked against live streams; Hum plays the best stream YouTube actually offers.
- Connecting YouTube Music after choosing a Google account still opens Google’s sign-in page: Google does not let other apps reuse the phone’s Google login.

## 0.4.0-beta.10 (versionCode 54)

### Changed
- The whole app now follows your accent colour. Pick Cobalt, Moss, Oxblood or Ink and the page, cards, dock, nav bar and mini player take that colour’s tint, in dark and light. Berry (the default) keeps the plum look.
- With From the cover, the background and mini player follow the colour of the song that is playing.

### Known
- The background changes in one step when you change song or accent; it does not fade.
- Connecting YouTube Music after choosing a Google account still opens Google’s sign-in page: Google does not let other apps reuse the phone’s Google login.

## 0.4.0-beta.9 (versionCode 53)

### Fixed
- Sign in with Google should work again. Beta.8 changed Hum's signing key and Google no longer recognised the app; Hum's release key is now registered with Google and accepted by the app.

## 0.4.0-beta.8 (versionCode 52)

### New
- A new loading animation. Four small bars rise and fall in a wave in place of the old ring, on Home, lyrics, sources and everywhere Hum waits. With reduced motion on, the bars hold still.
- Home shows song-shaped placeholders while the first picks load, instead of an empty page.
- The Home update card has What’s new: tap it to read the release notes before choosing Update or Later.

### Fixed
- Pull to refresh no longer draws a circle over the Home title when Hum loads on its own. The circle now appears only when you pull.

### Changed
- Hum is now signed with its own release key instead of the Android debug key. Android will not update an app across different keys, so installs of beta.1 to beta.7 cannot update to this one: uninstall Hum once, then install beta.8. Uninstalling removes Hum's settings and library, so export anything you want to keep first. From beta.8 on, updates install over each other as before.
- README now calls the app Hum throughout.

## 0.4.0-beta.7 (versionCode 51)

### New
- Updates now show on Home. When a new version is out, a card at the top of Home offers Update or Later. Update downloads and checks the file, then opens the installer; Later hides the card until you next open the app. Settings → About still shows the release notes.

### Fixed
- Settings → Sources → Playback sources: the Apple Music and TIDAL buttons, Add a source, Done and Check and save are now the same width and line up with the panel edges.
- The install hint now says to allow updates from Hum (it said Music).

## 0.4.0-beta.6 (versionCode 50)

### New
- Import playlists from a folder: Import playlist → Choose a folder of playlists. Every M3U/M3U8, PLS, XSPF, CSV or JSON file in it, subfolders included, becomes a playlist, and local songs are read from the same folder. A folder with songs but no playlist files becomes one playlist per folder of songs, named after the folder.
- Settings → About shows what’s new in an update (its release notes) before you download or install it.

### Fixed
- Importing songs from your device showed its progress under Export downloads. Import progress now appears under Import audio, and export progress stays under Export downloads.

## 0.4.0-beta.5 (versionCode 49)

### Fixed
- Lyrics no longer leave a big blank gap under Original / English. The lyric window now fills the space under the player on any phone size, opening the lyrics scrolls them into view, and the current line stays on screen and follows the song.
- The update buttons (Check updates, Install update, Download) are the same height, share the row evenly and line up with the rest of the About card.

### Changed
- While lyrics are open the cover shrinks (and folds away on short phones) so the words get the room; it returns when you close them.
- Lyrics no longer show a source or credit line under them.
- Open-source licences is removed from Settings → About for now; it comes back with the expanded list.

## 0.4.0-beta.4 (versionCode 48)

### New
- English lyrics now read in English letters, like the song's own language: Kannada “ನಾನು” shows as “nanu”, Hindi, Tamil, Telugu and the rest the same way.
- The Original / English choice sits with the lyrics, applies to every song, and can be changed any time from the player.
- Export downloads to a folder on your phone (Settings → Sources → Export downloads).
- Import music from your device: one file, many files, a folder with its subfolders, or several folders one after another.
- Spotify home now shows your liked songs and playlists, not only albums.
- Songs you play are added to your YouTube Music history, so they appear in Listen again. Turn it off with Settings → Privacy → Keep listening history.
- Releases are now named Hum.apk, and the README and About page use the Hum name.

### Fixed
- Synced lyrics keep the current line centred in a window sized for your screen, and return to it a moment after you scroll away.

### Changed
- Browse is removed from Explore; Discover covers it.

### Known
- Spotify sign-in through the browser (Chrome) is not built yet.
- Spotify playlist create/add is not built yet (YouTube Music only).
- Listen again can take a few minutes to refresh on YouTube Music's side.

## 0.4.0-beta.3 (versionCode 47)

### New
- What’s new: Settings → About now shows this changelog inside the app, offline.
- Multichannel decoding: the build includes an LGPL FFmpeg decoder for E-AC-3 (Dolby Digital Plus), AC-3 and ALAC, so 5.1 files decode and the Original / Processed toggle can apply the DSP renderer to them. The decoder source is attached to the release.

### Known
- Spotify sign-in through the browser (Chrome) is not built yet.
- Spotify playlist create/add is not built yet (YouTube Music only).
- Stereo sources still play unprocessed by design; processing applies to multichannel sources.

## 0.4.0-beta.2 (versionCode 46)

### New
- Lyrics move with the music: the current line is large and bright, the rest sit back, and the list glides along. Tap a line to jump there. Time-synced lines come from LRCLIB when the song is there, otherwise plain lyrics.
- Lyrics language: switch between Original and English (translated with Google Translate, remembered per song).
- Berry is the default accent, and presses use a rounded highlight instead of a rectangle.

### Fixed
- Home: the end of the feed and Library → Playlists no longer stall or show an error.
- Now playing: the queue no longer overlaps the player.
- Spotify sign-in: the embedded page hides the Google / Facebook / Apple buttons that it blocks.
- Processed audio: the build includes the DSP renderer (ABI 3), so it loads instead of reporting "unavailable". Stereo sources still play unprocessed by design; processing applies to multichannel sources.

### Known
- Spotify sign-in through the browser (Chrome) is not built yet.
- The FFmpeg decoder (E-AC-3 / ALAC) is not in the release build, so multichannel files are not decoded yet.

## 0.4.0-beta.1 (versionCode 45)

### New
- Hum look: Berry colours, floating pill nav, Stage player, pinned player, top-tab Settings.
- Motion: tab fade-through, pill slide, content cascade, player expand, play/pause morph, like burst.
- Lyrics from YouTube Music, downloads, playlist imports.

### Fixed
- Spotify sign-in page showed blank.
- Podcasts chip removed from Home.
- Listening history failed to save on Windows.

### Known
- Spotify playlist create/add is not built yet (YouTube Music only).
- Android Auto and the notification restyle are unverified.

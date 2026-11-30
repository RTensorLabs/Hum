# Hum for Mac — UI Revamp Design Notes

This document summarizes the visual system, tokens, components, and interaction parity for the Hum for Mac revamp mockups in `macOS/design/revamp/`. It is written so the styles and patterns can be implemented directly in `macOS/Sources/Hum.css`, `Hum.js`, and `Providers.js`.

---

## 1. Design Principles

1. **Brand Continuity (`#241322` Plum + `#FF4D9D` Berry + `#FBF1F7` Paper)**:
   Bring the Mac app out of generic neutral grey (`#242527`) into Hum's own plum-night and rose-paper palette—matching the pink-headphone app icon and Android's `Hum` look (`Look.kt`).
2. **Native Mac Craft**:
   Use the macOS `SF Pro` system font stack (`-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", system-ui`), an 8px spatial rhythm, translucent vibrancy-style window chrome (`--frame-glass`), and a lifted inner `.sheet` canvas (`border-top-left-radius: 16px`).
3. **Android Feature & Interaction Parity**:
   Preserve the exact actions and mental model from the Android Jetpack Compose app (`SongActions.kt`, `HomeShelves.kt`, `ProviderShelves.kt`, `LyricsPanel.kt`, `ListeningRoom.kt`):
   - `⋮` More options menu on every playable row (Play now, Play next, Add to queue, Start radio, Add to playlist, Save to Library, YouTube Music Like/Dislike, Open in YouTube Music/Spotify, Copy link, Share).
   - YouTube Music home mood chips (`All`, `Energize`, `Relax`, `Focus`, `Commute`, `Workout` — podcasts omitted).
   - Full Listening Room view (`now-playing.html`) with live synced lyrics, Original / English letters toggle, and side `Up next` queue.
   - In-app provider sign-in window/sheet (`signin.html`) keeping sign-in inside Hum.
4. **Accessible Contrast Across All Themes & Accents**:
   Light mode deepens every accent (`#C8176F` berry, `#1D5CD6` blue, `#0C7A55` mint, `#B25206` amber) so active text, links, and icons maintain >= 4.5:1 contrast on paper surfaces. Accent switching also subtly re-hues the background/panel surfaces (matching Android's `Look.tintedTo`).

---

## 2. Type Scale

Font stacks:
- **UI / Display**: `-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", system-ui, sans-serif`
- **Monospace / Tabular**: `"SF Mono", ui-monospace, Menlo, monospace` (`font-variant-numeric: tabular-nums` on durations, seek timestamps, and track numbers)

| Role | Size / Line-height | Weight | Tracking |
| --- | --- | --- | --- |
| Page / Album Hero Title (`h1`) | `32–36px` / `1.12` | `800` | `-0.03em` |
| Section Heading (`h2`) | `19px` / `1.15` | `700` | `-0.02em` |
| Mix Card / Top Hit Title (`h3`) | `20px` / `1.15` | `800` | `-0.02em` |
| Synced Lyric (Active Line) | `24px` / `1.35` | `700` | `-0.02em` |
| Synced Lyric (Inactive Line) | `21px` / `1.35` | `700` | `-0.02em` |
| Song Row / Tile Title | `13–13.5px` / `1.4` | `600` | `0` |
| Body / Nav / Controls | `13px` / `1.45` | `500` | `0` |
| Secondary / Subtitle / Caption | `12px` / `1.4` | `400–600` | `0` |
| Group Label / Micro Metadata | `11px` / `1.3` | `700` | `0.02–0.05em` |

---

## 3. Spacing & Layout Grid

Base unit: **8px** (4px half-step for tight icon/text gaps).

- **Window size (default)**: `1200×780`, corner radius `16px`
- **Top Playback Bar (`--bar`)**: `76px` height
- **Sidebar (`--side`)**: `220px` width, `4px 12px 14px` padding, `32px` nav row height
- **Up Next / Lyrics Drawer**: `308px` width (pushing the sheet on wide windows)
- **Sheet Canvas Padding**: `26px 32px 44px`, max content width `1100px`
- **Section Rhythm**: `32px` top margin between sections (`14px` below section heading)
- **Shelves & Grids**: `14px` horizontal gap, `18px` vertical gap; 6 columns on desktop tiles, 3 columns for Quick Picks & Mix Cards, 4 columns for Mood Cards.

---

## 4. Color Tokens (CSS Custom Properties)

### Dark Theme (Default: `berry`)
```css
:root {
  --canvas: #0d070c;
  --frame: #1b0e1a;
  --frame-glass: rgba(27, 14, 26, 0.86);
  --sheet: #150b14;
  --panel: #241322;
  --raise: #2f1a2d;
  --raise2: #3d223a;
  --ink: #fbf1f7;
  --ink2: #dfc9d7;
  --muted: #b49aae;
  --line: rgba(251, 241, 247, 0.10);
  --line-strong: rgba(251, 241, 247, 0.18);
  --accent: #ff4d9d;
  --accent-hover: #ff6dad;
  --accent-ink: #2a0615;
  --accent-soft: rgba(255, 77, 157, 0.16);
  --accent-glow: rgba(255, 77, 157, 0.28);
  --ok: #5be3a6;
  --ok-soft: rgba(91, 227, 166, 0.15);
}
```

### Light Theme (`berry`)
```css
[data-theme="light"] {
  --canvas: #efe4eb;
  --frame: #f3e4ee;
  --frame-glass: rgba(243, 228, 238, 0.88);
  --sheet: #fbf1f7;
  --panel: #f0dce9;
  --raise: #e7cde0;
  --raise2: #dcc0d4;
  --ink: #1e0f1c;
  --ink2: #4b3146;
  --muted: #6e4f66;
  --line: rgba(30, 15, 28, 0.10);
  --line-strong: rgba(30, 15, 28, 0.18);
  --accent: #c8176f;
  --accent-hover: #ae105f;
  --accent-ink: #ffffff;
  --accent-soft: rgba(200, 23, 111, 0.12);
  --accent-glow: rgba(200, 23, 111, 0.18);
  --ok: #0e7c50;
  --ok-soft: rgba(14, 124, 80, 0.12);
}
```

### Accent Tokens (Dark / Light)
- **Berry (default)**: `--accent: #ff4d9d` / `#c8176f`, surfaces plum (`#150b14` / `#fbf1f7`)
- **Blue**: `--accent: #7eb9ff` / `#1d5cd6`, surfaces midnight indigo (`#0c121e` / `#f5f8fe`)
- **Mint**: `--accent: #77e3b8` / `#0c7a55`, surfaces deep pine (`#0a1612` / `#f3fbf7`)
- **Amber**: `--accent: #ffbd69` / `#b25206`, surfaces warm espresso (`#16100a` / `#fcf7f0`)

---

## 5. Component Inventory

- **Top Playback Bar (`.bar`)**: Traffic-light clearance + `hum` headphone mark, transport (`prev`, circular `pp`, `next`), centered `now` module (clickable 52px artwork opening Listening Room, title/artist, Save heart, audio source pill with active accent dot, animated SVG sine-wave seek bar), and right tools (volume slider, Listening Room expand button, Lyrics drawer toggle, Up Next drawer toggle).
- **Sidebar (`.side`)**: `⌘K` Search box, primary & Explore links, Library & Import Audio, Playlists with 18px miniature covers, Settings, and bottom `Picks from` provider segmented switcher (`YouTube` / `Spotify` / `Mac`) with connection indicator.
- **Filter Chips (`.chips` / `.chip`)**: Pill toggles matching Android `ProviderFilters`.
- **Quick Picks Panel (`.panel-grid` + `.cols`)**: 3-column song row grid on a lifted `--panel` surface.
- **Mix Cards (`.mix-card`)**: 2×2 artwork collage background, dark bottom scrim, bold title, and glowing circular accent play button.
- **Square Art Tile (`.tile`)**: 1:1 artwork with 1px inner specular highlight, hover zoom, and floating play button.
- **Track Row (`.row` & `.list`)**: Track index, cover, title/artist, album column, source badge (`FLAC`, `5.1`, `YT Music`), Save heart, `⋮` More options button, and tabular duration.
- **Song Actions Popover (`.pop`)**: Track header + grouped Android `SongActions.kt` actions (queue, radio, playlist/library, YouTube Music Like/Dislike, external link, copy, share).
- **Listening Room Stage (`.room-stage`)**: Radial cover glow backdrop, 316px artwork, `5.1 → Stereo · Downmix` speaker-dot indicator pill, interactive waveform + full transport (`Shuffle`, `Prev`, `Play/Pause`, `Next`, `Repeat`), scrollable `Synced Lyrics` with `Original` / `English letters` toggle, and pinned `Up next` queue with `Autoplay radio` switch.
- **Settings Cards (`.scard` / `.srow`)**: Pill section tabs, status pills (`Connected as …` / `Not connected`), inline theme & accent swatch selectors, and playback switches.
- **In-App Sign-In Sheet (`.signin-win`)**: Modal sheet inside Hum with header strip (`Sign in to YouTube Music` / `Spotify`), local-session security banner, and embedded auth surface.

---

## 6. What Changes from the Current Mac UI (`Hum.css` / `Hum.js` / `Providers.js`)

1. **Restore & Upgrade Hidden Chrome**:
   `Hum.css` currently hides `.prov`, `#bLyr`, `#tabLyr`, and `#auto`. Re-enabling them brings the sidebar provider switcher, the Lyrics tab inside the right drawer, and the Autoplay toggle back into the live app.
2. **Plum-Tinted Brand Tokens & Pill Controls**:
   Replace flat neutral greys (`#242527`, `#17181a`) with the deep plum / rose-paper tokens above, and upgrade rectangular `.btn` buttons (`border-radius: 8px`) to pill buttons (`border-radius: 999px`) matching Android `Look.button`.
3. **Full Listening Room Route (`now-playing.html`)**:
   Clicking the bottom/top bar artwork currently jumps to the album page (`nowAlbum`) or is disabled for online tracks (`Providers.js` line 429). Make clicking the artwork (or the new expand button `#bRoom`) open the full Listening Room view inside `.sheet`, including synced lyrics (`LyricsPanel.kt` parity) and surround downmix mode switching.
4. **Richer Home & Library Shelves**:
   Upgrade `Providers.js` `providerRows` (which currently renders every online Home/Discover/Library section as a flat vertical list) into proper horizontal card shelves, 4-row Quick Picks grids, 2×2 collage Mix Cards, Mood/Genre cards on Discover, and a `Liked Music` hero + playlist grid on Online Library.
5. **Polished `⋮` Song Menu & Settings Status**:
   Upgrade `#pop` in `Providers.js` with the track preview header, grouped dividers, and icons from `SongActions.kt`; upgrade Settings with status pills (`Connected as …`) and visual theme/accent swatches.

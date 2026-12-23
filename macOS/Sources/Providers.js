"use strict";

const providerNames = {local: "On this Mac", youtube: "YouTube Music", spotify: "Spotify"};
const accentSwatches = {
  auto: "Palette",
  berry: "Berry",
  blue: "Blue",
  mint: "Mint",
  amber: "Amber",
  acid: "Acid Green"
};
const appearanceThemes = {system: "System", dark: "Dark", light: "Light"};
// Each palette sets every surface, text and accent colour for both modes.
// Contrast was checked for WCAG AA: text pairs reach at least 4.5:1.
const palettes = {
  classic: {name: "Black Cherry", mood: "Black Cherry at night, Rosewater by day",
    dark: {"canvas": "#24111c", "frame": "#291621", "panel": "#341d2a", "raise": "#402534", "raise2": "#553245", "ink": "#fceaf1", "ink2": "#e8cdda", "muted": "#d9b5c6", "room-wash": "#623148", "accent": "#ffa6c2", "accent-ink": "#27101c", "pop-bg": "#341d2a"},
    light: {"canvas": "#fff2f3", "frame": "#fae9ed", "panel": "#fff0f2", "raise": "#f4dfe6", "raise2": "#eac9d5", "ink": "#3e1930", "ink2": "#573246", "muted": "#694454", "room-wash": "#eac9d5", "accent": "#a32651", "accent-ink": "#fff8fb", "pop-bg": "#fff8fb"}},
  rosewater: {name: "Rosewater Refined", mood: "A late-afternoon florist",
    dark: {"canvas": "#1f0f19", "frame": "#26131f", "panel": "#301a28", "raise": "#3b2231", "raise2": "#4e2f43", "ink": "#fbe9f0", "ink2": "#e6cbd7", "muted": "#cfaabb", "room-wash": "#5a2b42", "accent": "#ff9fbd", "accent-ink": "#2a0f1d", "pop-bg": "#301a28"},
    light: {"canvas": "#fff4f2", "frame": "#f9e8e8", "panel": "#fff8f6", "raise": "#f3dde0", "raise2": "#e7c5cc", "ink": "#36152b", "ink2": "#52303f", "muted": "#644350", "room-wash": "#e9c7d0", "accent": "#9c2152", "accent-ink": "#fff8fa", "pop-bg": "#fffafa"}},
  whisky: {name: "Whisky & Brass", mood: "A back-room bar at 1am",
    dark: {"canvas": "#17110d", "frame": "#1d1611", "panel": "#271d16", "raise": "#32261d", "raise2": "#43342a", "ink": "#f6ead8", "ink2": "#dccbb2", "muted": "#bfaa90", "room-wash": "#4a3520", "accent": "#e3b25a", "accent-ink": "#1d1408", "pop-bg": "#271d16"},
    light: {"canvas": "#f7efe0", "frame": "#efe3cd", "panel": "#fbf5e8", "raise": "#e8d9bd", "raise2": "#d9c4a0", "ink": "#2a1d12", "ink2": "#4a3826", "muted": "#5e4a35", "room-wash": "#dcc7a0", "accent": "#8f2020", "accent-ink": "#fff6ea", "pop-bg": "#fdf8ee"}},
  tidewater: {name: "Tidewater", mood: "A cold harbour at dawn",
    dark: {"canvas": "#0a1620", "frame": "#0e1c28", "panel": "#14283a", "raise": "#1a3348", "raise2": "#254560", "ink": "#e6f1f7", "ink2": "#c3d6e2", "muted": "#9fb8c8", "room-wash": "#1d4a5e", "accent": "#5fd0d0", "accent-ink": "#06222a", "pop-bg": "#14283a"},
    light: {"canvas": "#f1f7f9", "frame": "#e4eff3", "panel": "#f8fcfd", "raise": "#d6e6ec", "raise2": "#bdd5df", "ink": "#0f2a38", "ink2": "#2c4655", "muted": "#3f5a69", "room-wash": "#bcd8e2", "accent": "#0a6c80", "accent-ink": "#f2fcff", "pop-bg": "#fafdfe"}},
  marquee: {name: "Marquee", mood: "A gig poster",
    dark: {"canvas": "#0b0b0d", "frame": "#101012", "panel": "#17171a", "raise": "#202024", "raise2": "#2e2e34", "ink": "#ffffff", "ink2": "#e0e0e6", "muted": "#b4b4be", "room-wash": "#2b2a14", "accent": "#f5e642", "accent-ink": "#0b0b0d", "pop-bg": "#17171a"},
    light: {"canvas": "#fbfaf5", "frame": "#f0efe6", "panel": "#ffffff", "raise": "#e6e4d8", "raise2": "#d0cdbd", "ink": "#0b0b0d", "ink2": "#2a2a2e", "muted": "#494950", "room-wash": "#dcdacb", "accent": "#2323d9", "accent-ink": "#ffffff", "pop-bg": "#ffffff"}},
  newsprint: {name: "Newsprint", mood: "A Sunday arts supplement",
    dark: {"canvas": "#141413", "frame": "#191918", "panel": "#212120", "raise": "#2a2a28", "raise2": "#3a3a37", "ink": "#efede6", "ink2": "#d3d0c6", "muted": "#aeaba0", "room-wash": "#2f3326", "accent": "#b5c78a", "accent-ink": "#1a2010", "pop-bg": "#212120"},
    light: {"canvas": "#f3f2ee", "frame": "#eae8e2", "panel": "#f8f7f3", "raise": "#dedbd2", "raise2": "#c9c5b8", "ink": "#1f1f1d", "ink2": "#3d3d39", "muted": "#4b4b46", "room-wash": "#d6d3c6", "accent": "#4d5f3a", "accent-ink": "#f8f8f0", "pop-bg": "#faf9f6"}},
  velvet: {name: "Velvet Booth", mood: "A late-night vinyl bar",
    dark: {"canvas": "#120e1f", "frame": "#181329", "panel": "#211a38", "raise": "#2a2147", "raise2": "#3b305f", "ink": "#efeaff", "ink2": "#d3c9f0", "muted": "#b0a4d6", "room-wash": "#3a2a63", "accent": "#ffb454", "accent-ink": "#1f1204", "pop-bg": "#211a38"},
    light: {"canvas": "#f6f3fb", "frame": "#ece6f6", "panel": "#fbf9fe", "raise": "#ded4ef", "raise2": "#c9bae3", "ink": "#221840", "ink2": "#3d3260", "muted": "#4c4170", "room-wash": "#d2c6ea", "accent": "#5b2fc4", "accent-ink": "#fbf8ff", "pop-bg": "#fdfcff"}},
  forest: {name: "Forest Radio", mood: "A cabin shortwave at night",
    dark: {"canvas": "#0e1712", "frame": "#121d17", "panel": "#19281f", "raise": "#213429", "raise2": "#2d4638", "ink": "#e9f3e6", "ink2": "#c9dcc6", "muted": "#a3bba2", "room-wash": "#25472f", "accent": "#ff9a76", "accent-ink": "#2a0f06", "pop-bg": "#19281f"},
    light: {"canvas": "#f2f5ec", "frame": "#e6ecdc", "panel": "#f8faf3", "raise": "#d8e2c9", "raise2": "#c3d2ae", "ink": "#15281c", "ink2": "#2f4535", "muted": "#435a49", "room-wash": "#cddbb8", "accent": "#a53410", "accent-ink": "#fff8f3", "pop-bg": "#fafcf6"}},
  clay: {name: "Clay", mood: "A terracotta studio at golden hour",
    dark: {"canvas": "#1e120d", "frame": "#25160f", "panel": "#2f1c14", "raise": "#3b2418", "raise2": "#50321f", "ink": "#fbeadc", "ink2": "#e8cdb8", "muted": "#d0ad94", "room-wash": "#5a3320", "accent": "#ff9a62", "accent-ink": "#2a1006", "pop-bg": "#2f1c14"},
    light: {"canvas": "#fbf1e6", "frame": "#f4e4d2", "panel": "#fff7ee", "raise": "#ecd5bd", "raise2": "#dfbf9f", "ink": "#3a1a12", "ink2": "#58352a", "muted": "#6b4538", "room-wash": "#e6c8a8", "accent": "#a83a18", "accent-ink": "#fff7f0", "pop-bg": "#fffaf4"}}
};
const paletteTokens = ["canvas", "frame", "panel", "raise", "raise2", "ink", "ink2", "muted", "room-wash", "accent-ink", "pop-bg"];
function paletteCSS() {
  const block = colours => paletteTokens.map(token => `--${token}: ${colours[token]};`).join(" ") + ` --sheet: ${colours.canvas};`;
  return Object.entries(palettes).map(([id, palette]) =>
    `.win[data-palette="${id}"] { ${block(palette.dark)} --pal-night: ${palette.dark.accent}; --pal-day: ${palette.light.accent}; }\n`
    + `.win[data-palette="${id}"][data-theme="light"] { ${block(palette.light)} }`).join("\n")
    + `\n.win[data-accent="auto"] { --accent-night: var(--pal-night); --accent-day: var(--pal-day); }`;
}
{
  const style = document.createElement("style");
  style.id = "palettes";
  style.textContent = paletteCSS();
  document.head.append(style);
}

const systemLight = matchMedia("(prefers-color-scheme: light)");
let settings = {source: "local", theme: "dark", palette: "classic", accent: "auto", history: true, ...preferences.settings};
// Before palettes, Berry was the default accent. Let those settings follow the palette instead; Black Cherry's own accent is Berry.
if (!Object.hasOwn(preferences.settings || {}, "palette") && settings.accent === "berry") settings.accent = "auto";
let appleMusicStatus = {authorized: false, subscribed: false, hasLibrary: false, name: null};
let appleMusicPlayback = {videoId: null, position: 0, duration: 0, playing: false, loading: false, error: null, quality: ""};
const accounts = new Map();
const requests = new Map();
const feedPages = new Map();
const onlineItems = new Map();
let settingsSection = "playback";
let collection = null;
let onlineSearch = null;
let searchTimer;
let onlineQueue = [];
let onlineIndex = -1;
const recordingMatches = new Map();
const youtubeDurations = new Map();
const feedTTL = 30 * 60 * 1000;

function onlineSource() { return Object.hasOwn(providerNames, settings.source) ? settings.source : "local"; }
function rememberHistory() { return settings.history; }

function setSettings(changes) {
  settings = {...settings, ...changes};
  preferences.settings = settings;
  saveLibrary();
  applyAppearance();
}

function accentPreset() {
  return Object.hasOwn(accentSwatches, settings.accent) ? settings.accent : "auto";
}
function palettePreset() {
  return Object.hasOwn(palettes, settings.palette) ? settings.palette : "classic";
}

// The mode on screen. Read this, not the window's data-theme: during a theme cross-fade that attribute
// changes a frame later than the settings, and pages drawn in between would show the old mode.
function shownTheme() {
  const theme = Object.hasOwn(appearanceThemes, settings.theme) ? settings.theme : "dark";
  return theme === "system" ? (systemLight.matches ? "light" : "dark") : theme;
}

function applyAppearance() {
  const theme = Object.hasOwn(appearanceThemes, settings.theme) ? settings.theme : "dark";
  const win = $("win");
  const next = {theme: shownTheme(), accent: accentPreset(), palette: palettePreset()};
  const apply = () => Object.assign(win.dataset, next);
  // Colours cross-fade when the look changes, instead of snapping. The first paint and Reduce Motion skip it.
  const changed = win.dataset.theme && Object.keys(next).some(k => win.dataset[k] !== next[k]);
  if (changed && document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(apply);
  else apply();
  post("appearance", {theme});
}

systemLight.addEventListener("change", () => {
  if (settings.theme !== "system") return;
  applyAppearance();
  if (view === "settings") renderPage();
});

// Spotify's page may first have to open: the native side allows 60 s for that and 35 s for the answer, and reports it.
const requestLimit = {youtube: 35_000, spotify: 105_000};

function providerRequest(provider, method, args = {}, action = "provider") {
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      requests.delete(id);
      reject(new Error(providerNames[provider] + " did not respond. Retry or check the connection in Settings."));
    }, requestLimit[provider] || requestLimit.youtube);
    requests.set(id, {resolve, reject, timeout});
    post(action, {provider, method, args, id});
  });
}

window.humUI.providerSignedIn = ({provider}) => {
  if (providerNames[provider]) accountAction(provider, "verifyProvider");
};

window.humUI.providerSignInProblem = ({provider, message}) => {
  if (!providerNames[provider]) return;
  accounts.set(provider, String(message || "").slice(0, 240));
  if (view === "settings") renderPage();
};

window.humUI.providerReply = ({id, result}) => {
  const call = requests.get(id);
  if (!call) return;
  requests.delete(id);
  clearTimeout(call.timeout);
  if (result.error) call.reject(new Error(result.error.message || "The provider could not complete the request."));
  else call.resolve(result);
};

window.humUI.appleMusicPlayback = (snapshot) => {
  appleMusicPlayback = {...appleMusicPlayback, ...snapshot};
  playerBar();
};

window.humUI.appleMusicEnded = ({videoId}) => {
  if (appleMusicPlayback.videoId === videoId) {
    appleMusicPlayback = {...appleMusicPlayback, videoId: null, playing: false};
    playerBar();
    onlineFinished(videoId, true);
  }
};

window.humUI.appleMusicStatus = (status) => {
  appleMusicStatus = {...appleMusicStatus, ...status};
  if (view === "settings") renderPage();
};

window.humUI.appleMusicMatch = (match) => {
  // Store match result for the current item
  if (onlineNow?.item) {
    onlineNow.appleMusicMatch = match;
  }
};

function option(name, selected, choices) {
  return `<select data-setting="${name}" aria-label="${esc(name === "source" ? "Recommendation source" : name)}">` +
    Object.entries(choices).map(([value, label]) =>
      `<option value="${value}" ${selected === value ? "selected" : ""}>${esc(label)}</option>`).join("") + "</select>";
}

function settingsPage() {
  const tabs = {playback: "Playback", accounts: "Accounts", appearance: "Appearance", library: "Library", privacy: "Privacy", about: "About"};
  const sections = Object.entries(tabs).map(([id, label]) =>
    `<button data-do="settingsSection" data-id="${id}" role="tab" aria-selected="${id === settingsSection}">${label}</button>`).join("");
  const row = (name, note, control = "") =>
    `<div class="srow"><div><h3>${esc(name)}</h3>${note ? `<p>${note}</p>` : ""}</div>${control}</div>`;
  const pills = (key, choices) => `<div class="seg" role="group" aria-label="${esc(key)}">${Object.entries(choices).map(([value, label]) =>
    `<button data-do="setAppearance" data-k="${key}" data-v="${value}" aria-pressed="${settings[key] === value}">${label}</button>`).join("")}</div>`;
  const account = provider => {
    const status = accounts.get(provider) || "";
    const connected = status.startsWith("Connected");
    const busy = /…$/.test(status);
    const pill = `<span class="status-pill ${connected ? "ok" : "idle"}"><i></i>${connected ? "Connected" : busy ? "Working" : "Not connected"}</span>`;
    return `<div class="srow"><div><h3>${providerNames[provider]} ${pill}</h3><p role="status">${esc(status || "Sign in to use your account’s catalogue.")}</p></div>
      <div class="sactions">
        ${connected ? "" : button("connectProvider", "Sign in", "", `data-id="${provider}"`, true)}
        ${button("verifyProvider", "Verify", "", `data-id="${provider}"`)}
        ${connected ? button("disconnectProvider", "Disconnect", "", `data-id="${provider}"`) : ""}
      </div></div>`;
  };
  const appleMusicAccount = () => {
    const hasSubscription = appleMusicStatus.subscribed;
    const hasLibrary = appleMusicStatus.hasLibrary;
    const isAuthorized = appleMusicStatus.authorized;
    const connected = isAuthorized;  // Previews work for everyone who's authorized
    const pillClass = hasSubscription ? "ok" : (isAuthorized ? "idle" : "off");
    const pillText = hasSubscription ? "Subscribed" : (isAuthorized ? "Previews" : "Not connected");
    const pill = `<span class="status-pill ${pillClass}"><i></i>${pillText}</span>`;
    let statusText;
    if (hasSubscription) {
      statusText = "Lossless and Dolby Atmos streaming available.";
    } else if (hasLibrary) {
      statusText = "Library songs play in full. Other songs play as previews.";
    } else if (isAuthorized) {
      statusText = "Songs play as previews. Subscribe for full lossless playback.";
    } else {
      statusText = "Sign in to use Apple Music.";
    }
    return `<div class="srow"><div><h3>Apple Music ${pill}</h3><p>${esc(statusText)}</p></div>
      <div class="sactions">
        ${button("authorizeAppleMusic", isAuthorized ? "Refresh" : "Authorize", "", "", !isAuthorized)}
      </div></div>`;
  };
  const pages = {
    playback: () => row("Music source", "Home, Discover, Library and Playlists all come from this source.", option("source", onlineSource(), providerNames))
      + (appleMusicStatus.authorized ? row("Audio source",
          appleMusicStatus.subscribed
            ? "When available, play lossless hi-res from Apple Music instead of YouTube."
            : appleMusicStatus.hasLibrary
              ? "Play from your Music library. Other songs play as previews."
              : "Play song previews from Apple Music.",
          `<div class="seg" role="group"><button data-do="setAudioSource" data-v="appleMusic" aria-pressed="${settings.audioSource === "appleMusic"}">${appleMusicStatus.subscribed ? "Apple Music" : appleMusicStatus.hasLibrary ? "Music Library" : "Previews"}</button>
           <button data-do="setAudioSource" data-v="youtube" aria-pressed="${settings.audioSource !== "appleMusic"}">YouTube</button></div>`) : "")
      + row("Autoplay", "When the queue ends, keep playing YouTube Music radio for the last song.",
        `<label class="setting-checkbox"><input type="checkbox" data-setting="autoplay" ${settings.autoplay !== false ? "checked" : ""}> Autoplay similar songs</label>`)
      + row("Surround playback", esc(state.surroundRenderer || "Play a supported surround file to compare listening modes."),
        state.surroundRenderer ? button("surround", "Listening mode", "") : ""),
    accounts: () => appleMusicAccount() + account("youtube") + account("spotify") +
      '<p class="snote">Apple Music uses your Mac sign-in. YouTube and Spotify sign in through Hum windows.</p>',
    appearance: () => row("Mode", "System follows your Mac’s appearance.", pills("theme", appearanceThemes))
      + row("Palette", esc(palettes[palettePreset()].name + " · " + palettes[palettePreset()].mood))
      + `<div class="palette-grid" role="group" aria-label="Palette">${Object.entries(palettes).map(([id, palette]) => {
        const mode = shownTheme() === "light" ? palette.light : palette.dark;
        const chips = ["canvas", "raise2", "ink", "accent"].map(token => `<i style="background:${mode[token]}"></i>`).join("");
        return `<button class="palette-card" data-do="setAppearance" data-k="palette" data-v="${id}" aria-pressed="${palettePreset() === id}"
          style="--pc-bg:${mode.frame};--pc-ink:${mode.ink};--pc-muted:${mode.muted};--pc-accent:${mode.accent}">
          <span class="palette-chips">${chips}</span><b>${esc(palette.name)}</b><small>${esc(palette.mood)}</small></button>`;
      }).join("")}</div>`
      + row("Accent colour", accentPreset() === "auto" ? "The palette’s own accent" : accentSwatches[accentPreset()], `<div class="accent-row" role="group" aria-label="Accent colour">${Object.entries(accentSwatches).map(([id, label]) =>
        `<button class="swatch-btn" data-do="setAppearance" data-k="accent" data-v="${id}" data-accent="${id}" aria-pressed="${accentPreset() === id}"
          aria-label="${label}" title="${label}"><i></i></button>`).join("")}</div>`),
    library: () => row("Local music", "Import files or a folder into your Hum library.",
      `<div class="sactions">${importButton}${button("importFolder", "Import Folder", "plus")}</div>`),
    privacy: () => `<div class="srow"><label class="setting-checkbox"><input type="checkbox" data-setting="history" ${settings.history ? "checked" : ""}> Keep listening history</label>
      ${button("clearHistory", "Clear History", "")}</div>`,
    about: () => row("Hum for Mac", "Local playback, YouTube Music and Spotify catalogue browsing.")
  };
  return title("Settings") + `<div class="stabs" role="tablist" aria-label="Settings section">${sections}</div>
    <div class="scard">${pages[settingsSection]()}</div>`;
}

const artworkHosts = ["img.youtube.com", "www.gstatic.com"];
// Spotify serves mixes, charts and collages from many subdomains; the catalogue bridge accepts the same two domains.
const spotifyArtwork = /\.(?:scdn\.co|spotifycdn\.com)$/;
const googleArtwork = /^(?:(?:lh\d|yt\d)\.googleusercontent\.com|yt\d\.ggpht\.com)$/;
const ytimgArtwork = /^(?:i\d?\.ytimg\.com|img\.youtube\.com)$/;

function providerArtwork(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password &&
      (artworkHosts.includes(url.hostname) || spotifyArtwork.test(url.hostname) || googleArtwork.test(url.hostname) || ytimgArtwork.test(url.hostname)
        // Generated covers such as Replay Mix's collage ("/image/mixart?r=…").
        || url.hostname === "music.youtube.com" && url.pathname.startsWith("/image/"))
      ? url.href : "";
  } catch { return ""; }
}

// Like Android's ArtworkUrl: ask the provider for a rendition sized for where the cover is drawn.
// YouTube often hands over a 60px or 120px thumbnail, which is what made covers look blurry.
const ytimgSizes = ["default", "mqdefault", "hqdefault", "sddefault", "hq720", "maxresdefault"];
function artworkUrl(value, px) {
  const href = providerArtwork(value);
  if (!href) return "";
  const target = px <= 120 ? 120 : px <= 240 ? 240 : px <= 544 ? 544 : 1200;
  const url = new URL(href);
  if (googleArtwork.test(url.hostname)) {
    const marker = href.lastIndexOf("=");
    if (marker < 0) return href + "=w" + target + "-h" + target;
    const sizing = href.slice(marker + 1);
    if (!/(?:^|-)[whs]\d+/.test(sizing)) return href;
    return href.slice(0, marker + 1) + sizing.split("-").map(part => /^[whs]\d+$/.test(part) ? part[0] + target : part).join("-");
  }
  if (ytimgArtwork.test(url.hostname)) {
    const match = url.pathname.match(/^(.*\/)(default|mqdefault|hqdefault|sddefault|hq720|maxresdefault)\.(jpg|webp)$/);
    if (!match) return href;
    const wanted = target <= 240 ? "mqdefault" : target <= 544 ? "hqdefault" : "maxresdefault";
    // Never trade a larger rendition for a smaller one; signed query strings belong to the original file name.
    if (ytimgSizes.indexOf(match[2]) >= ytimgSizes.indexOf(wanted)) return href;
    return url.origin + match[1] + wanted + "." + match[3];
  }
  return href;
}

/** A sized cover that falls back to the provider's original URL when the larger rendition doesn't exist. */
function artImg(value, px, lazy = true) {
  const original = providerArtwork(value);
  if (!original) return "";
  const src = artworkUrl(original, px);
  return `<img src="${esc(src)}"${src !== original ? ` data-fallback="${esc(original)}"` : ""} alt=""${lazy ? ' loading="lazy"' : ""} decoding="async" referrerpolicy="no-referrer">`;
}

function artworkFailed(image) {
  if (!(image instanceof HTMLImageElement) || !image.closest(".album-art, .cov, #nArt, .room-art, .art")) return;
  if (image.dataset.fallback) {
    const fallback = image.dataset.fallback;
    delete image.dataset.fallback;
    image.src = fallback;
  } else if (!image.dataset.failed) {
    image.dataset.failed = "1";
    image.insertAdjacentHTML("afterend", I.note);
    image.remove();
  }
}
document.addEventListener("error", event => artworkFailed(event.target), true);
// YouTube answers a rendition it doesn't have with a small grey 120x90 picture instead of an error.
document.addEventListener("load", event => {
  const image = event.target;
  if (image.naturalWidth === 120 && image.naturalHeight === 90
    && /^https:\/\/(?:i\d?\.ytimg|img\.youtube)\.com\/.*\/(?:mqdefault|hqdefault|sddefault|hq720|maxresdefault)\.(?:jpg|webp)/.test(image.src)) artworkFailed(image);
}, true);

function onlineEntry(provider, item) {
  if (!item || typeof item.id !== "string" || typeof item.title !== "string") return null;
  const key = provider + ":" + item.id;
  onlineItems.set(key, {...item, provider});
  const image = artImg(item.artwork, 544);
  return {key, item: onlineItems.get(key), subtitle: item.artist || item.subtitle || (item.kind === "browse" ? "" : item.kind) || "",
    art: image || I.note};
}

function onlineRow(entry) {
  const {key, item, subtitle, art} = entry;
  return `<div class="row${onlineNow?.key === key ? " is-on" : ""}"><button class="main" data-do="openOnlineItem" data-id="${esc(key)}" data-q>
      <span class="cov album-art">${art}</span>
      <span class="two"><b class="ell">${esc(item.title)}</b><span class="ell">${esc(subtitle)}</span></span>
    </button>${playable(item) ? `<button class="ib act more-btn" data-do="onlineMenu" data-id="${esc(key)}"
      aria-label="More options for ${esc(item.title)}" aria-haspopup="menu">${I.more}</button>` : ""}</div>`;
}

function onlineTile(entry) {
  const {key, item, subtitle, art} = entry;
  const on = onlineNow?.key === key;
  const round = item.kind === "artist" ? " round" : "";
  return `<div class="tile${on ? " is-on" : ""}${round}"><div class="art">
      <button class="open album-art" data-do="openOnlineItem" data-id="${esc(key)}" data-q aria-label="${esc("Open " + item.title)}">${art}</button>
      ${playable(item) ? `<button class="pl" data-do="openOnlineItem" data-id="${esc(key)}"
        aria-label="${esc((on && onlinePlayback.playing ? "Pause " : "Play ") + item.title)}">${on && onlinePlayback.playing ? I.pause : I.play}</button>` : ""}
    </div><div class="cap"><b class="ell">${esc(item.title)}</b><span class="ell">${esc(subtitle)}</span></div></div>`;
}

function providerRows(provider, items) {
  return `<div class="list compact provider-list">${items.map(item => onlineEntry(provider, item)).filter(Boolean).map(onlineRow).join("")}</div>`;
}

// Catalogue links with no artwork (New releases, Charts, Moods) read as a row of labelled buttons, not empty covers.
function browseIcon(name) {
  return /new|release/i.test(name) ? I.disc : /chart|top/i.test(name) ? I.queue
    : /podcast|radio/i.test(name) ? I.radio : I.compass;
}

// Song rows read best as a Quick picks grid; albums, playlists and artists as a shelf of covers.
function providerShelf(provider, items) {
  const entries = items.map(item => onlineEntry(provider, item)).filter(Boolean);
  if (entries.length && entries.every(entry => entry.item.kind === "browse" && !providerArtwork(entry.item.artwork)))
    return `<div class="browse-links provider-list">${entries.map(({key, item}) => `<button class="browse-link" data-do="openOnlineItem"
      data-id="${esc(key)}">${browseIcon(item.title)}<span>${esc(item.title)}</span></button>`).join("")}</div>`;
  const songs = entries.filter(entry => playable(entry.item)).length;
  return songs * 2 >= entries.length
    ? `<div class="panel-grid"><div class="cols provider-list">${entries.map(onlineRow).join("")}</div></div>`
    : `<div class="shelf provider-list">${entries.map(onlineTile).join("")}</div>`;
}

function providerSections(provider, result) {
  const sections = result.sections || [];
  if (!sections.length) return blank("This catalogue has no items to show.");
  return sections.map(row => row.title === "" ? providerShelf(provider, row.items || [])
    : section(row.title || providerNames[provider], providerShelf(provider, row.items || []))).join("");
}

// Every Library page reads the selected account's own music, like Android. Spotify's Web API gives liked songs,
// playlists and saved albums in one "library" answer; Hum keeps its own list of Spotify songs played here.
const accountViews = ["albums", "artists", "songs", "saved", "recent"];
const youtubeShelves = {
  albums: {method: "browse", args: {id: "FEmusic_liked_albums"}},
  artists: {method: "browse", args: {id: "FEmusic_library_corpus_track_artists"}},
  songs: {method: "browse", args: {id: "FEmusic_liked_videos"}},
  saved: {method: "playlist-tracks", args: {id: "LM"}, title: "Liked songs"},
  recent: {method: "browse", args: {id: "FEmusic_history"}}
};
const spotifyShelves = {albums: "albums", songs: "tracks", saved: "tracks"};
const spotifyShelfNames = {albums: "Your albums", songs: "Liked songs", saved: "Liked songs"};
const playedOnline = (preferences.playedOnline || []).filter(item => item && typeof item.id === "string");

function feedKey(source, which) {
  return source === "spotify" && accountViews.includes(which) ? "library" : which;
}

function libraryEntry(source, which) {
  if (source === "spotify" && which === "recent") {
    const items = playedOnline.filter(item => item.provider === "spotify");
    return {result: {sections: items.length ? [{title: "Played in Hum", items}] : []}};
  }
  const entry = feedPages.get(source + ":" + feedKey(source, which));
  if (source !== "spotify" || !accountViews.includes(which) || !entry?.result) return entry;
  const rows = (entry.result.sections || []).filter(row => row.key === spotifyShelves[which]);
  const unavailable = (entry.result.unavailable || []).filter(name => name === spotifyShelfNames[which]);
  return {...entry, result: {...entry.result, sections: rows, unavailable}};
}

function rememberOnline(item) {
  if (!rememberHistory() || item.provider !== "spotify") return;
  const {provider, id, title, artist, artwork, kind, durationMs} = item;
  const index = playedOnline.findIndex(entry => entry.provider === provider && entry.id === id);
  if (index >= 0) playedOnline.splice(index, 1);
  playedOnline.unshift({provider, id, title, artist, artwork, kind, durationMs});
  playedOnline.length = Math.min(playedOnline.length, 50);
  preferences.playedOnline = playedOnline;
  saveLibrary();
}

// On-device listening signals, ported from Android's Recommender: what you finish, what you skip, and when.
// They only rank what YouTube Music suggests; nothing leaves this Mac.
const playEvents = (preferences.playEvents || []).filter(event => event && /^[A-Za-z0-9_-]{11}$/.test(event.videoId));
const DAY = 24 * 60 * 60 * 1000;
const decay = age => Math.exp(-Math.LN2 * Math.max(0, age) / (14 * DAY));
const artistNames = value => String(value || "").split(/[,&•]/).map(name => name.trim()).filter(Boolean);
const mainArtist = track => artistNames(track.artist)[0]?.toLowerCase() || track.videoId || track.id;

function recordPlay(selection) {
  if (!rememberHistory() || !selection?.videoId) return;
  const playback = selection.useAppleMusic ? appleMusicPlayback : onlinePlayback;
  const position = playback.position || 0;
  if (position <= 0) return;
  const duration = onlineCatalogueDuration() || playback.duration || 0;
  const {title, artist, artwork} = selection.item;
  playEvents.unshift({videoId: selection.videoId, title, artist: artist || "", artwork: artwork || "", at: Date.now(),
    skipped: position < 30 && (!duration || position < duration * 0.5)});
  playEvents.length = Math.min(playEvents.length, 400);
  preferences.playEvents = playEvents;
  saveLibrary();
}

function trackScores(events, now) {
  const scores = new Map();
  for (const event of events) scores.set(event.videoId, (scores.get(event.videoId) || 0) + decay(now - event.at) * (event.skipped ? -0.8 : 1));
  return scores;
}

function artistAffinity(events, now) {
  const scores = new Map();
  for (const event of events) {
    const weight = decay(now - event.at) * (event.skipped ? -0.6 : 1);
    for (const name of artistNames(event.artist)) scores.set(name.toLowerCase(), (scores.get(name.toLowerCase()) || 0) + weight);
  }
  return scores;
}

const songOf = item => ({...item, videoId: videoID(item), id: item.id || "yt:" + item.videoId, kind: item.kind || "song"});
const dislikedArtist = (track, affinity) => artistNames(track.artist).some(name => (affinity.get(name.toLowerCase()) || 0) < -1.5);

/** Up to `count` seeds by different artists: two favourites, the last song played through, then a rotating pick. */
function seedTracks(events, saved, count, now, rotation) {
  const scores = trackScores(events, now);
  const savedIds = new Set(saved.map(track => track.videoId));
  const tracks = new Map([...events, ...saved].map(track => [track.videoId, songOf(track)]));
  const score = track => (scores.get(track.videoId) || 0) + (savedIds.has(track.videoId) ? 0.5 : 0);
  const artists = new Set();
  const ranked = [...tracks.values()].filter(track => (scores.get(track.videoId) || 0) > 0 || savedIds.has(track.videoId))
    .sort((a, b) => score(b) - score(a)).filter(track => !artists.has(mainArtist(track)) && artists.add(mainArtist(track)));
  if (ranked.length <= count) return ranked;
  const picked = new Map(ranked.slice(0, 2).map(track => [track.videoId, track]));
  const used = new Set([...picked.values()].map(mainArtist));
  const last = events.find(event => !event.skipped && !used.has(mainArtist(event)) && (scores.get(event.videoId) || 0) > 0);
  if (last) { picked.set(last.videoId, songOf(last)); used.add(mainArtist(last)); }
  const rest = ranked.slice(2, 14).filter(track => !used.has(mainArtist(track)));
  for (let i = 0; i < rest.length && picked.size < count; i++) {
    const track = rest[(i + rotation) % rest.length];
    if (!used.has(mainArtist(track))) { used.add(mainArtist(track)); picked.set(track.videoId, track); }
  }
  return [...picked.values()].slice(0, count);
}

/** Songs that several favourites lead to, early in their radio, by artists you like, rank highest. */
function mixPools(pools, events, size, now) {
  const affinity = artistAffinity(events, now);
  const scores = trackScores(events, now);
  const recent = new Set(events.filter(event => now - event.at < 3 * DAY).map(event => event.videoId));
  const candidates = new Map();
  for (const pool of pools) pool.forEach((track, index) => {
    if (!track.videoId || recent.has(track.videoId) || (scores.get(track.videoId) || 0) < 0 || dislikedArtist(track, affinity)) return;
    const previous = candidates.get(track.videoId);
    candidates.set(track.videoId, {track, score: (previous?.score || 0) + 1 / (1 + index / 5)});
  });
  const ranked = [...candidates.values()].map(({track, score}) => {
    const known = artistNames(track.artist).map(name => affinity.get(name.toLowerCase())).filter(value => value !== undefined);
    return {track, score: score + (known.length ? Math.max(-2, Math.min(2, Math.max(...known))) * 0.3 : 0.15)};
  }).sort((a, b) => b.score - a.score).map(entry => entry.track);
  const perArtist = new Map();
  const picked = ranked.filter(track => {
    const count = perArtist.get(mainArtist(track)) || 0;
    if (count >= 2) return false;
    perArtist.set(mainArtist(track), count + 1);
    return true;
  }).slice(0, size);
  // Spread: the same artist doesn't play twice in a row where that can be avoided.
  const out = [];
  while (picked.length) {
    const lastArtist = out.length ? mainArtist(out[out.length - 1]) : null;
    const index = Math.max(0, picked.findIndex(track => mainArtist(track) !== lastArtist));
    out.push(picked.splice(index, 1)[0]);
  }
  return out;
}

/** Leave out suggestions you skipped or heard in the last few days. */
function freshItems(items, now = Date.now()) {
  const scores = trackScores(playEvents, now);
  const recent = new Set(playEvents.filter(event => now - event.at < 3 * DAY).map(event => event.videoId));
  return items.filter(item => { const id = videoID(item); return !id || (!recent.has(id) && !((scores.get(id) || 0) < 0)); });
}

// Personal rows on Home ("Mixed for you") and Discover ("Because you like …", "Artists like …"), as on Android.
const personalRows = new Map();
let mixRotation = 0;
let historySeeds = null;

async function listenedSeeds(refresh) {
  if (playEvents.filter(event => !event.skipped).length >= 8) return [];
  if (!historySeeds || refresh) {
    historySeeds = providerRequest("youtube", "browse", {id: "FEmusic_history"})
      .then(result => (result.sections || []).flatMap(row => row.items || []).filter(item => videoID(item)).slice(0, 40).map(songOf))
      .catch(() => { historySeeds = null; return []; });
  }
  return historySeeds;
}

async function loadPersonal(which, refresh = false) {
  if (onlineSource() !== "youtube" || !["home", "discover"].includes(which)) return;
  const previous = personalRows.get(which);
  if (previous && !refresh && (previous.loading || Date.now() - previous.at < feedTTL)) return;
  const entry = {loading: true, sections: previous?.sections || []};
  personalRows.set(which, entry);
  try {
    const now = Date.now();
    const saved = await listenedSeeds(refresh);
    // Discover takes two of your top six seeds, a different pair on each Refresh.
    const pool = seedTracks(playEvents, saved, which === "home" ? 4 : 6, now, mixRotation);
    const seeds = which === "home" ? pool : [0, 1].map(i => pool[(mixRotation * 2 + i) % pool.length]).filter((seed, i, all) => seed && all.indexOf(seed) === i);
    const sections = [];
    if (which === "home") {
      const pools = await Promise.all(seeds.map(seed => providerRequest("youtube", "radio", {videoId: seed.videoId})
        .then(result => (result.tracks || []).map(songOf), () => [])));
      const mixed = mixPools(pools, playEvents, 25, now);
      if (mixed.length) sections.push({title: "Mixed for you", items: mixed});
    } else {
      const related = await Promise.all(seeds.map(seed => providerRequest("youtube", "related", {videoId: seed.videoId}).catch(() => null)));
      related.forEach((result, index) => {
        const rows = result?.sections || [];
        const songs = freshItems(rows.flatMap(row => row.items || []).filter(item => videoID(item)));
        if (songs.length >= 4) sections.push({title: "Because you like " + seeds[index].title, items: songs.slice(0, 20)});
        if (index === 0) {
          const artists = rows.flatMap(row => row.items || []).filter(item => item.kind === "artist");
          const name = artistNames(seeds[0].artist)[0];
          if (artists.length >= 3 && name) sections.push({title: "Artists like " + name, items: artists.slice(0, 16)});
        }
      });
    }
    entry.sections = sections;
  } catch {
    entry.sections = previous?.sections || [];
  } finally {
    entry.loading = false;
    entry.at = Date.now();
    if (personalRows.get(which) === entry && onlineSource() === "youtube" && view === which) renderPage();
  }
}

/** Personal rows first; the feed then leaves out songs they already show (and, on Home, songs you just heard or skipped). */
function withPersonalRows(which, result) {
  const mine = onlineSource() === "youtube" ? personalRows.get(which)?.sections || [] : [];
  if (!mine.length && which !== "home") return result;
  const taken = new Set(mine.flatMap(row => row.items.map(item => videoID(item) || item.id)));
  const sections = (result.sections || []).map(row => {
    let items = (row.items || []).filter(item => !taken.has(videoID(item) || item.id));
    if (which === "home") items = freshItems(items);
    return {...row, items: items.length ? items : row.items};
  });
  return {...result, sections: [...mine, ...sections]};
}

// Autoplay: like Android's RadioQueue, keep the music going with radio for the song playing: Spotify's for a Spotify
// song while Spotify is the source, else YouTube Music's.
const autoplay = {tried: new Set(), loading: false, waiting: false};

async function extendWithRadio(force = false) {
  const done = () => { if (!autoplay.loading) autoplay.waiting = false; };
  if (settings.autoplay === false || !onlineNow || autoplay.loading || onlineQueue.length >= 200) return done();
  if (!force && onlineIndex < onlineQueue.length - 2) return done();
  const item = onlineNow.item, video = onlineNow.videoId || videoID(item);
  const spotify = onlineSource() === "spotify" && item.provider === "spotify" ? item.id : "";
  const seed = spotify || video;
  if (!seed || autoplay.tried.has(seed)) return done();
  autoplay.tried.add(seed);
  autoplay.loading = true;
  const queue = onlineQueue;
  let added = 0;
  try {
    let songs = [], provider = "spotify";
    if (spotify) {
      try { songs = ((await providerRequest("spotify", "radio", {id: spotify})).items || []).filter(song => song.kind === "track" && song.id !== spotify); }
      catch (error) { if (!video) throw error; }
    }
    if (!songs.length && video) {
      provider = "youtube";
      songs = (await providerRequest("youtube", "radio", {videoId: video})).tracks || [];
    }
    if (queue !== onlineQueue) return;
    const now = Date.now();
    const scores = trackScores(playEvents, now);
    const affinity = artistAffinity(playEvents, now);
    const queued = new Set(onlineQueue.flatMap(item => [item.id, videoID(item) || recordingMatches.get(item.id)]).filter(Boolean));
    for (const track of songs) {
      const id = provider === "spotify" ? recordingMatches.get(track.id) || track.id : videoID(track);
      if (!id || queued.has(id) || (scores.get(id) || 0) < 0 || dislikedArtist(track, affinity) || onlineQueue.length >= 200) continue;
      queued.add(id);
      const key = provider + ":" + track.id;
      onlineItems.set(key, {...track, provider});
      onlineQueue.push(onlineItems.get(key));
      added++;
    }
  } catch {
    // Radio is a bonus: the queue simply ends when there is nothing more. The next song, or the end, asks again.
    autoplay.tried.delete(seed);
  } finally {
    autoplay.loading = false;
    const waiting = autoplay.waiting;
    autoplay.waiting = false;
    if (added && queue === onlineQueue) {
      if (waiting) stepOnline(1);
      else { if (onlineNow && !onlineNow.useAppleMusic) prefetchNext(); playerBar(); queuePanel(); }
    }
  }
}

function onlineFinished(videoId, appleMusic) {
  if (onlineNow?.videoId === videoId && !!onlineNow.useAppleMusic === appleMusic) songFinished();
}

function songFinished() {
  if (onlineQueue[onlineIndex + 1]) { stepOnline(1); return; }
  autoplay.waiting = true;
  extendWithRadio(true);
}

// Pull to refresh, as on the phone: at the top of Home or Discover, pull down with two fingers and let go.
const pull = {distance: 0, last: 0, armed: false, timer: 0};
const pullThreshold = 110;
const canPull = () => ["home", "discover"].includes(view) && onlineSource() !== "local";

// The same mark as Android's pull indicator: a round chip holding the Hum spinner (four bars in a wave)
// that grows and fades in as you pull, and stays while the page reloads.
const humSpinner = '<span class="hum-spinner" role="progressbar" aria-label="Loading"><i></i><i></i><i></i><i></i></span>';

function pageBusy(which) {
  const source = onlineSource();
  return !!(feedPages.get(source + ":" + feedKey(source, which))?.loading || personalRows.get(which)?.loading);
}

function showPull(fraction, refreshing = false) {
  let chip = $("pullHint");
  if (!refreshing && fraction < 0.02) { chip?.remove(); return; }
  if (!chip) {
    chip = document.createElement("div");
    chip.id = "pullHint";
    chip.innerHTML = humSpinner;
    $("win").append(chip);
  }
  const box = $("page").closest(".scroll").getBoundingClientRect();
  const pulled = Math.min(1, fraction);
  chip.style.left = box.left + box.width / 2 + "px";
  chip.style.top = box.top + 12 + "px";
  chip.style.opacity = refreshing ? 1 : pulled;
  chip.style.transform = `translateX(-50%) scale(${refreshing ? 1 : 0.6 + 0.4 * pulled})`;
}

function pullRefresh() {
  const which = view;
  actions.refreshFeed({id: which});
  showPull(1, true);
  const started = Date.now();
  const watch = setInterval(() => {
    if (pageBusy(which) && view === which && Date.now() - started < 30000) return;
    clearInterval(watch);
    showPull(0);
  }, 250);
}

document.addEventListener("wheel", event => {
  const scroller = $("page").closest(".scroll");
  if (!scroller?.contains(event.target) || !canPull() || event.deltaX && Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
  const now = performance.now();
  // A pull only counts when the gesture starts at the top; a fling that coasts up to the top doesn't refresh.
  if (now - pull.last > 250) { pull.distance = 0; pull.armed = scroller.scrollTop <= 0; }
  pull.last = now;
  if (!pull.armed) return;
  if (scroller.scrollTop > 0) { pull.armed = false; pull.distance = 0; showPull(0); return; }
  pull.distance = Math.max(0, pull.distance - event.deltaY);
  showPull(pull.distance / pullThreshold);
  clearTimeout(pull.timer);
  pull.timer = setTimeout(() => {
    const ready = pull.distance >= pullThreshold;
    pull.distance = 0;
    pull.armed = false;
    if (ready && canPull()) pullRefresh(); else showPull(0);
  }, 200);
}, {passive: true});

document.addEventListener("keydown", event => {
  if (event.metaKey && !event.shiftKey && event.key.toLowerCase() === "r" && canPull()) { event.preventDefault(); pullRefresh(); }
});

const emptyMessages = {
  albums: "Albums you save will appear here.", artists: "Artists from your library will appear here.",
  songs: "Songs in your library will appear here.", saved: "Songs you like will appear here.",
  recent: "Songs you play will appear here."
};

// The account's playlists for the sidebar. They reload when Hum comes back to the front (at most once a minute),
// so a playlist made on another device shows up without a relaunch; the old list stays on screen meanwhile.
const accountPlaylists = new Map();

async function loadAccountPlaylists(source, refresh = false) {
  const previous = accountPlaylists.get(source);
  if (source === "local" || (previous && !refresh) || previous?.loading) return;
  const entry = {loading: true, items: previous?.items || [], at: Date.now()};
  accountPlaylists.set(source, entry);
  const show = () => { if (accountPlaylists.get(source) === entry && onlineSource() === source) sidebar(); };
  const loaded = new Map();
  try {
    // Spotify answers 50 at a time.
    for (let page = 0, offset = 0; page < 20; page++) {
      const result = await providerRequest(source, "playlists", offset ? {offset} : {});
      if (accountPlaylists.get(source) !== entry) return;
      for (const item of result.playlists || result.items || []) loaded.set(item.id, {...item, kind: "playlist"});
      if (!(result.nextOffset > offset)) break;
      offset = result.nextOffset;
      if (loaded.size > entry.items.length) { entry.items = [...loaded.values()]; show(); }
    }
    entry.items = [...loaded.values()];
  } catch (error) {
    entry.error = error.message;
    if (loaded.size > entry.items.length) entry.items = [...loaded.values()];
  } finally {
    entry.loading = false;
    show();
  }
}

window.addEventListener("focus", () => {
  const source = onlineSource(), entry = accountPlaylists.get(source);
  if (entry && Date.now() - (entry.at || 0) > 60000) loadAccountPlaylists(source, true);
});

function playlistNav() {
  const source = onlineSource();
  if (source === "local") return null;
  loadAccountPlaylists(source);
  const entry = accountPlaylists.get(source);
  const rows = (entry?.items || []).map(item => {
    const key = source + ":" + item.id;
    onlineItems.set(key, {...item, provider: source});
    const current = view === "onlineCollection" && collection?.item.provider === source && collection.item.id === item.id;
    return `<button class="nav" data-do="openOnlineItem" data-id="${esc(key)}" ${current ? 'aria-current="page"' : ""}>
      ${I.note}<span class="t ell">${esc(item.title)}</span></button>`;
  }).join("");
  const linked = accounts.get(source)?.startsWith("Connected") || preferences.linked?.includes(source);
  const note = rows ? "" : `<p class="nav-note" role="status">${entry?.loading ? "Loading…" : !linked ? "Sign in to see playlists."
    : entry?.error ? esc(entry.error) + ' <button class="link" data-do="reloadPlaylists">Retry</button>' : "No playlists yet"}</p>`;
  return rows + note + (source === "youtube" ? `<button class="nav" data-do="newYouTubePlaylist">${I.plus}New Playlist</button>` : "");
}

function onlinePage(which, label) {
  const source = onlineSource();
  const entry = libraryEntry(source, which);
  let contents = blank("Loading " + providerNames[source] + "…");
  const empty = emptyMessages[which];
  if (entry?.error) contents = blank(entry.error) + button("reloadOnline", "Retry", "", `data-id="${which}"`);
  if (entry?.result) {
    const result = ["home", "discover"].includes(which) ? withPersonalRows(which, entry.result) : entry.result;
    contents = source === "spotify" && which === "artists" ? blank("Spotify doesn't share followed artists with Hum yet.")
      : !result.sections?.length && result.unavailable?.length ? ""
      : !result.sections?.length && empty ? blank(empty) : providerSections(source, result);
    if (entry.result.unavailable?.length) contents += blank("Spotify couldn't load: " + entry.result.unavailable.join(", ") + ".")
      + button("reloadOnline", "Refresh Library", "", `data-id="${which}"`);
    if (entry.error) contents += blank(entry.error);
    if (entry.result.hasMore) contents += button("reloadOnline", entry.loading ? "Loading…" : "Load More", "",
      `data-id="${which}" data-more="true" ${entry.loading ? "disabled" : ""}`);
  }
  const create = source === "youtube" && which === "library" && entry?.result
    ? button("newYouTubePlaylist", "New Playlist", "plus") : "";
  const status = accounts.get(source);
  // The sidebar already names the source; only say something here when the account needs attention.
  const subtitle = status && !status.startsWith("Connected") ? status : "";
  return title(label, subtitle) + (create ? `<div class="btns">${create}</div>` : "") + contents;
}

function loadOnlineView(destination) {
  const source = onlineSource();
  const which = destination === "onlineLibrary" ? "library"
    : ["home", "discover", ...accountViews].includes(destination) ? destination : null;
  if (!which || source === "local" || (source === "spotify" && which === "recent")) return;
  // History changes with every play, so Recently Played is always refreshed (quietly) on arrival.
  if (which === "recent") { const entry = feedPages.get(source + ":recent"); if (entry) entry.at = 0; }
  loadFeed(feedKey(source, which));
  loadPersonal(which);
}

async function loadFeed(which, refresh = false, more = false) {
  const source = onlineSource();
  if (source === "local") return;
  const key = source + ":" + which;
  const previous = feedPages.get(key);
  // A page older than feedTTL refreshes in the background; the loaded music stays on screen meanwhile.
  const stale = previous?.result && !previous.loading && Date.now() - (previous.at || 0) > feedTTL;
  if (previous && !stale && (!refresh || previous.loading)) return;
  const quiet = stale && !refresh;
  const request = {loading: true, result: more || quiet ? previous?.result : null};
  let shown = request, failure = "";
  feedPages.set(key, request);
  if (refresh) renderPage();
  try {
    const youtubeLibrary = which === "library" && source === "youtube";
    const shelf = source === "youtube" ? youtubeShelves[which] : null;
    const method = shelf ? shelf.method : youtubeLibrary ? "music-library" : which === "discover" ? (source === "youtube" ? "explore" : "home") : which;
    const spotifyLibrary = source === "spotify" && which === "library";
    const offsets = more && spotifyLibrary ? previous?.result?.offsets : undefined;
    const result = await providerRequest(source, method, {more, ...(shelf?.args || {}), ...(offsets ? {offsets} : {})});
    // Library grids come without a heading; the page title already names them.
    if (shelf) for (const row of result.sections || []) if (/^(Browse|From YouTube Music)$/.test(row.title)) row.title = "";
    if (result.tracks && !result.sections) result.sections = result.tracks.length ? [{title: shelf?.title || "Songs", items: result.tracks}] : [];
    if (more && previous?.result) {
      if (spotifyLibrary) {
        const sections = new Map(previous.result.sections.map(row => [row.key, row]));
        for (const row of result.sections) {
          const existing = sections.get(row.key);
          sections.set(row.key, {...row, items: [...(existing?.items || []), ...row.items]});
        }
        result.sections = [...sections.values()];
      } else {
        // A continuation of the last shelf (more liked songs, more of "Today") extends it instead of repeating its title.
        const sections = [...previous.result.sections];
        for (const row of result.sections || []) {
          const last = sections[sections.length - 1];
          if (last && last.title === row.title) sections[sections.length - 1] = {...last, items: [...last.items, ...row.items]};
          else sections.push(row);
        }
        result.sections = sections;
      }
    }
    request.result = result;
    request.at = Date.now();
  } catch (error) {
    // The loaded page stays, unless the account was disconnected meanwhile.
    if (quiet && feedPages.get(key) === request) { feedPages.set(key, previous); shown = previous; failure = error.message; }
    else request.error = error.message;
  } finally {
    request.loading = false;
    const showing = view === (which === "library" ? "onlineLibrary" : which) || feedKey(source, view) === which;
    if (feedPages.get(key) === shown && onlineSource() === source && showing) {
      renderPage();
      if (failure) notify(failure);
    }
  }
}

function searchProvider(query = $("q").value.trim()) {
  return onlineSource() === "spotify" && !/^https?:/i.test(query) ? "spotify" : "youtube";
}

function onlineSearchResults(query) {
  query = query.slice(0, 400);
  if (!onlineSearch || onlineSearch.query.toLocaleLowerCase() !== query || onlineSearch.provider !== searchProvider(query)) return "";
  const {provider, error, loading, songs, playlists} = onlineSearch;
  if (loading) return blank("Searching " + providerNames[provider] + "…");
  if (error) return blank(error);
  return (songs.length ? section(providerNames[provider], providerRows(provider, songs)) : blank("No songs found."))
    + (playlists.length ? section("Playlists", providerRows(provider, playlists)) : "");
}

function searchOnline() {
  clearTimeout(searchTimer);
  const query = $("q").value.trim().slice(0, 400);
  if (!query) { $("q").focus(); return; }
  const provider = searchProvider(query);
  if (onlineSearch?.query === query && onlineSearch.provider === provider && !onlineSearch.error) return;
  const request = {query, provider, loading: true, songs: [], playlists: []};
  onlineSearch = request;
  renderPage();
  const refresh = () => {
    if (view === "search" && onlineSearch === request && $("q").value.trim().slice(0, 400) === query) renderPage();
  };
  providerRequest(provider, provider === "youtube" ? "search-songs" : "search", provider === "youtube" ? {query} : {query, recent: true}).then(result => {
    request.songs = result.tracks || result.items || [];
    if (provider === "spotify") request.playlists = result.playlists || [];
  }).catch(error => { request.error = error.message; }).finally(() => {
    request.loading = false;
    refresh();
  });
  if (provider === "youtube" && !/^https?:/i.test(query)) {
    providerRequest(provider, "search-playlists", {query}).then(result => {
      request.playlists = result.playlists || [];
      if (!request.loading && request.playlists.length) refresh();
    }).catch(() => {});
  }
}

function onlineCollectionPage() {
  if (!collection) return title("Collection");
  const {item, result, error} = collection;
  const items = result?.items || result?.tracks || [];
  const rows = result && items.length ? providerRows(item.provider, items)
    : blank(error || (result ? "No songs in this collection." : "Loading collection…"));
  const rename = result?.editable && item.provider === "youtube" && !collection.radio
    ? button("renameYouTubePlaylist", "Rename Playlist", "") : "";
  const more = result?.hasMore || result?.nextOffset >= 0;
  return `<button class="back" data-do="closeOnlineCollection">${I.back}Back</button>`
    + title(item.title, providerNames[item.provider]) + rename + rows
    + (error && result && items.length ? blank(error) : "")
    + (more || error ? button("moreOnlineCollection", collection.loading ? "Loading…" : error ? "Retry" : "Load More", "",
      collection.loading ? "disabled" : "") : "");
}

async function loadCollection(request, more = false) {
  if (request.loading) return;
  request.loading = true;
  const {item, result: previous} = request;
  const spotify = item.provider === "spotify";
  const kind = item.kind === "album" ? "album" : "playlist";
  const browse = !spotify && !["album", "playlist"].includes(item.kind);
  const method = request.radio ? "radio" : browse ? "browse" : !spotify && kind === "playlist" ? "playlist-tracks" : "collection";
  try {
    const args = request.radio ? {id: item.id, videoId: videoID(item)} : spotify ? {uri: `spotify:${kind}:${item.id}`, offset: more ? previous.nextOffset : 0, preserveOccurrences: true}
      : {id: item.browseId || item.id, params: item.params || "", kind, more};
    request.error = null;
    const result = await providerRequest(item.provider, method, args);
    if (browse && !request.radio) result.items = (result.sections || []).flatMap(row => row.items || []);
    if (more) {
      result.items = [...(previous.items || previous.tracks || []), ...(result.items || result.tracks || [])];
      if (previous.editable) result.editable = true;
    }
    request.result = result;
  } catch (error) { request.error = error.message; }
  finally {
    request.loading = false;
    if (view === "onlineCollection" && collection === request) renderPage();
  }
}

// Is a song from one service the same recording as one from another?
// Two services rarely write a song's title the same way, so titles are read, not compared as text: each is taken apart into
// its core name, its guests, its film, its version (live, a remix, another language, part 2) and labels that change nothing
// (a remaster, "Official Audio", a subtitle). The same core name, one of the same artists, the same version and the same
// length make the same recording, whatever else is written. The more is left unsaid, the closer the length has to be.
// Android does the same (SpotifyModels.kt); recording-match.json and spotify-songs.json test both.
const matching = (() => {
  const set = words => new Set(words.split(" "));
  const letters = {ø: "o", ł: "l", đ: "d", ß: "ss", æ: "ae", œ: "oe", "&": " and "};
  const bracket = /[([]([^()[\]]*)[)\]]/, dash = /\s+(?:[-–—]+|\|)\s+/;
  const guestTail = /\s(?:feat\.?|ft\.?|featuring)\s+(.*)$/i, guestTag = /^\s*(?:feat\.?|ft\.?|featuring|with)\s+(.*)$/i, filmTag = /^\s*from\s+(.*)$/i;
  const names = /\s+(?:feat\.?|ft\.?|and|with)\s+|[,;&]/i, year = /^(?:19|20)\d\d$/, digits = /^\d+$/;
  const decoration = set("official audio video music lyric lyrics visualizer visualiser hd hq 4k mv clip");
  const labels = set("remaster remastered digital digitally radio single album original version edit mix explicit clean mono stereo soundtrack bonus track deluxe anniversary edition ost motion picture the");
  // Every language's English name, from the system: "(Hindi)" or "- Spanish Version" is a recording of its own.
  const languages = () => {
    const letter = [..."abcdefghijklmnopqrstuvwxyz"], names = new Intl.DisplayNames(["en"], {type: "language", fallback: "none"});
    return letter.flatMap(a => letter.map(b => names.of(a + b)?.toLowerCase())).filter(name => /^\p{L}{3,}$/u.test(name || "")).concat("mandarin", "cantonese");
  };
  const versions = set("live remix cover acoustic instrumental karaoke slowed sped nightcore extended demo tribute unplugged orchestral symphonic reprise interlude intro outro "
    + "session sessions medley mashup bootleg dub dubbed reverb 8d lofi piano acapella cappella part pt vol volume chapter act");
  for (const name of languages()) versions.add(name);
  // With a name in front these say which version it is: "Taylor's Version", "More Booty Mix".
  const named = set("version mix edit remix flip rework");
  const imitation = set("tribute karaoke cover covers lullaby lullabies style famous");
  const otherActs = new Set([...imitation, "kids", "players", "orchestra", "piano", "instrumental"]);
  // Share of a song's length the two services may differ by, and its bounds in milliseconds.
  const tolerance = (share, least, most) => ({most, of: length => Math.max(least, Math.min(most, length * share))});
  const sameName = tolerance(0.02, 2500, 6000), otherLabel = tolerance(0.03, 4000, 8000);
  const toTheSecond = 2000; // YouTube Music gives whole seconds.
  const likeness = 0.9, labelStep = 1, unsaidStep = 3, extraArtistStep = 0.5;
  const text = value => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]+/g, "").toLowerCase().replace(/[\u0300-\u036f]+/g, "")
    .replace(/['’‘`´ʼ]/g, "").replace(/[øłđßæœ&]/g, letter => letters[letter]).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const words = value => new Set(value.split(" ").filter(Boolean));
  const artists = value => String(value || "").split(names).map(name => text(name).replace(/ topic$/, "").replace(/^the /, "").trim()).filter(Boolean);
  const alike = (a, b) => {
    if (!a || !b) return false;
    const x = words(a), y = words(b);
    return a === b || [...x].filter(word => y.has(word)).length * 2 / (x.size + y.size) >= likeness;
  };
  const read = raw => {
    const guests = [], films = [], version = new Set(), label = new Set(), subtitles = [], tags = [];
    const number = word => digits.test(word) && !year.test(word);
    const withoutGuest = value => {
      const found = guestTail.exec(value);
      if (found) guests.push(...artists(found[1]));
      return found ? value.slice(0, found.index) : value;
    };
    let rest = String(raw || "").trim();
    // "(Everything I Do) I Do It for You": brackets at the start belong to the name.
    const first = bracket.exec(rest);
    if (first?.index === 0 && text(rest.slice(first[0].length))) rest = first[1] + " " + rest.slice(first[0].length);
    for (let found; (found = bracket.exec(rest));) { tags.push(found[1]); rest = rest.slice(0, found.index) + " " + rest.slice(found.index + found[0].length); }
    const [lead, ...more] = rest.split(dash);
    const name = withoutGuest(lead).trim().replace(/\s+/g, " "), core = text(name);
    for (const word of words(core)) if (versions.has(word)) version.add(word);
    for (const tag of [...tags, ...more].map(withoutGuest)) {
      const guest = guestTag.exec(tag);
      if (guest) { guests.push(...artists(guest[1])); continue; }
      for (const piece of tag.split(/[/;|]/)) {
        const film = filmTag.exec(piece);
        if (film) { if (text(film[1])) films.push(text(film[1])); continue; }
        const all = [...words(text(piece))], said = all.filter(word => !decoration.has(word));
        if (!said.length || said.every(number) && all.length > said.length) continue;
        const special = said.filter(word => versions.has(word));
        if (said.every(word => labels.has(word) || year.test(word))) {
          for (const word of said) if (word !== "version" && word !== "the") label.add(word === "remastered" ? "remaster" : word);
        } else if (special.length) {
          for (const word of [...special, ...said.filter(word => number(word) && !special.includes("live"))]) version.add(word);
        } else if (said.some(word => named.has(word) || number(word))) version.add(text(piece));
        else subtitles.push(text(piece));
      }
    }
    return {name, core, guests, films, subtitles, version: [...version].sort().join(), label: [...label].sort().join(), whole: [core, ...subtitles].join(" ")};
  };
  // "Dave Brubeck" and "The Dave Brubeck Quartet", but never a tribute act.
  const sameAct = (a, b) => {
    if (a === b) return true;
    const [small, large] = [words(a), words(b)].sort((x, y) => x.size - y.size);
    return small.size >= 2 && [...small].every(word => large.has(word)) && ![...large].some(word => !small.has(word) && otherActs.has(word));
  };
  const said = song => ` ${text(song.title + " " + (song.artist || ""))} `;
  /** How far a song is from the item: null when it is another recording, 0 when both services say the same, more for each thing only one says. */
  const distance = (item, song) => {
    const mineMs = Number(item.durationMs), length = Math.abs(mineMs - Number(song.durationMs));
    if (!(mineMs > 0) || !(Number(song.durationMs) > 0) || length > otherLabel.most) return null;
    const a = read(item.title), b = read(song.title);
    if (a.version !== b.version || !(alike(a.core, b.core) || alike(a.whole, b.whole))) return null;
    if (a.films.length && b.films.length && !a.films.some(x => b.films.some(y => alike(x, y)))) return null;
    const saidA = said(item), saidB = said(song), missing = (names, where) => names.some(name => !where.includes(` ${name} `));
    if (missing(b.guests, saidA) || missing([...words(text(song.artist))].filter(word => imitation.has(word)), saidA)) return null;
    const mine = artists(item.artist), theirs = artists(song.artist);
    if (!mine.some(x => theirs.some(y => sameAct(x, y)))) return null;
    let steps = (a.label !== b.label ? labelStep : 0) + (theirs.includes(mine[0]) ? 0 : labelStep);
    // Something only one of them says could be another recording, so the length has to agree to the second.
    const differ = !alike(a.whole, b.whole), unsaid = missing(a.guests, saidB) || differ;
    if (differ && a.subtitles.some(x => !b.subtitles.includes(x)) && b.subtitles.some(x => !a.subtitles.includes(x))) return null;
    if (unsaid) steps += unsaidStep;
    const most = (unsaid ? toTheSecond : steps ? otherLabel.of(mineMs) : sameName.of(mineMs));
    return length <= most ? steps : null;
  };
  // Videos are often titled "Artist - Song".
  const withoutArtist = song => {
    const [lead, ...rest] = String(song.title || "").split(" - "), named = artists(lead), by = artists(song.artist);
    return rest.length && named.length && named.every(name => by.includes(name)) ? {...song, title: rest.join(" - ")} : song;
  };
  /** The recording to play for the item: the closest one, and of equals the one listed first. */
  const best = (item, candidates) => {
    const known = said(item);
    let found, least = Infinity;
    for (const song of candidates) {
      const steps = distance(item, withoutArtist(song));
      const total = steps === null ? Infinity : steps + (artists(song.artist).every(name => known.includes(` ${name} `)) ? 0 : extraArtistStep);
      if (total < least) { least = total; found = song; }
    }
    return found;
  };
  /** A second, shorter search for when the full title and every artist found nothing. */
  const plainQuery = item => (read(item.title).name + " " + String(item.artist || "").split(", ")[0]).trim();
  return {distance, best, plainQuery};
})();

/** YouTube's recording of a Spotify song; the answer is kept, so the next song can be found before its turn. */
async function findRecording(item) {
  const known = recordingMatches.get(item.id);
  if (known) return known;
  const search = async (query, method = "search-songs") => matching.best(item, ((await providerRequest("youtube", method, {query: query.slice(0, 400)})).tracks || []).filter(videoID));
  const full = (item.title + " " + (item.artist || "")).trim(), plain = matching.plainQuery(item);
  const match = await search(full) || (plain === full ? null : await search(plain))
    || await search(plain, "search-videos"); // Some songs are on YouTube only as the artist's own video.
  if (!match) throw Object.assign(new Error("No matching recording was found on this Mac or YouTube Music."), {problem: "SPOTIFY_MATCH"});
  if (recordingMatches.size >= 256) recordingMatches.delete(recordingMatches.keys().next().value);
  recordingMatches.set(item.id, videoID(match));
  return videoID(match);
}

function localRecording(item) {
  const track = matching.best(item, state.tracks.map(track => ({id: track.id, title: track.title, artist: track.artist, durationMs: track.duration * 1000})));
  return track && tracks.get(track.id) || track;
}

// One song nobody can play must not end the queue. A song the queue moved on to by itself (or with Next) is passed over
// when the problem is that song; a song you picked keeps its error, and so does a problem the next song would have too.
const songProblems = new Set(["SPOTIFY_MATCH", "PLAYER_REJECTED", "NO_AUDIO", "LIVE_UNSUPPORTED", "VIDEO_MISMATCH"]);
const passing = {movedOn: false, count: 0, most: 5}; // More in a row means something else is wrong.

function passOver(problem) {
  if (!passing.movedOn || !songProblems.has(problem) || passing.count >= passing.most || !onlineQueue[onlineIndex + 1]) return false;
  passing.count++;
  notify("Skipped " + onlineNow.item.title + ": it isn’t available to play.");
  stepOnline(1);
  return true;
}

function videoID(item) {
  return item?.videoId || (item?.id.startsWith("yt:") ? item.id.slice(3) : "");
}

// Android's "More options" (⋮) glyph for song rows.

function onlineLink(item) {
  const video = videoID(item);
  if (video) return "https://music.youtube.com/watch?v=" + video;
  if (item?.provider === "spotify" && /^[A-Za-z0-9]{22}$/.test(item.id)) return "https://open.spotify.com/track/" + item.id;
  return "";
}

/** The same song options as Android's sheet, as a popover menu. */
function openOnlineMenu(element, key) {
  const item = onlineItems.get(key);
  if (!item) return;
  const video = videoID(item);
  const link = onlineLink(item);
  const rated = video && accounts.get("youtube")?.startsWith("Connected");
  const groups = [
    [null, [["onlinePlayNow", "Play now", "play"], ["onlinePlayNext", "Play next", "next"],
      ["onlineAppend", "Add to queue", "queue"], ["onlineRadio", "Start radio", "radio"]]],
    ["YouTube Music", rated ? [["onlineRate", "Like", "thumbUp", "LIKE"], ["onlineRate", "Dislike", "thumbDown", "DISLIKE"],
      ["onlineRate", "Remove rating", "x", "INDIFFERENT"]] : []],
    ["Share", link ? [["onlineOpen", item.provider === "spotify" ? "Open in Spotify" : "Open in YouTube Music", "ext"],
      ["onlineCopy", "Copy link", "link"]] : []]
  ].filter(([, entries]) => entries.length);
  const image = artImg(item.artwork, 240, false);
  const pop = $("pop");
  pop.innerHTML = `<div class="pop-head"><span class="cov album-art">${image || I.note}</span>
      <div class="ell"><b class="ell">${esc(item.title)}</b><span class="ell">${esc(item.artist || item.subtitle || "")}</span></div></div>`
    + groups.map(([name, entries], i) => (i ? `<div class="pop-sep"></div><div class="pop-grp">${name}</div>` : "")
      + entries.map(([action, label, icon, rating], n) =>
        `<button class="mi${!i && !n ? " hot-item" : ""}" data-do="${action}" data-id="${esc(key)}" data-rating="${rating || ""}" role="menuitem">${I[icon] || ""}<span>${esc(label)}</span></button>`).join("")).join("");
  const rect = element.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(window.innerWidth - 280, rect.right - 272)) + "px";
  pop.hidden = false;
  pop.style.top = Math.max(8, Math.min(window.innerHeight - pop.offsetHeight - 8, rect.bottom + 4)) + "px";
  pop.querySelector("button")?.focus();
}

function queueOnline(key, next) {
  const item = onlineItems.get(key);
  if (!item || !playable(item)) return;
  if (!onlineNow) {
    onlineQueue = [item];
    onlineIndex = 0;
    startOnlineItem(item);
    return;
  }
  if (next) onlineQueue.splice(onlineIndex + 1, 0, item);
  else onlineQueue.push(item);
  if (onlineNow.videoId && !onlineNow.useAppleMusic) prefetchNext();
  notify(next ? "Playing next" : "Added to queue");
  renderPage();
  playerBar();
  queuePanel();
}

function playable(item) {
  return videoID(item) || (item?.provider === "spotify" && item.kind === "track");
}

function openOnlineItem(key, element) {
  const item = onlineItems.get(key);
  if (!item) return;
  if (!playable(item)) { openCollection(item); return; }
  if (onlineNow?.key === key) { toggleOnlineSelection(); return; }
  const rows = [...(element?.closest(".provider-list")?.querySelectorAll("[data-q]") || [])]
    .filter(row => playable(onlineItems.get(row.dataset.id)));
  // A playlist can hold the same song twice: start from the row that was clicked.
  const clicked = element?.closest(".row, .tile")?.querySelector("[data-q]");
  onlineQueue = rows.length ? rows.map(row => onlineItems.get(row.dataset.id)) : [item];
  onlineIndex = rows.includes(clicked) ? rows.indexOf(clicked) : onlineQueue.indexOf(item);
  autoplay.tried.clear();
  startOnlineItem(item);
}

async function startOnlineItem(item, movedOn = false) {
  passing.movedOn = movedOn;
  recordPlay(onlineNow);
  // The Mac's own copy of the last song stops now, not when the next one has loaded.
  if (onlineNow?.localID && state.playing) post("toggle");
  autoplay.waiting = false;
  const selection = {item, key: item.provider + ":" + item.id};
  onlineNow = selection;
  onlinePlayback = {videoId: null, duration: 0, loading: true, position: 0};
  appleMusicPlayback = {videoId: null, duration: 0, loading: false, position: 0, playing: false};
  selection.useAppleMusic = false;
  refreshOnlineSelection();

  // Check if Apple Music should be used
  // Enable Apple Music for subscribers, library users, or anyone (previews work for all)
  const preferAppleMusic = settings.audioSource === "appleMusic" && appleMusicStatus.authorized;

  try {
    let id = videoID(item);
    if (!id) {
      post("stopOnline");
      const local = localRecording(item);
      if (local) {
        selection.localID = local.id;
        rememberOnline(item);
        post("playMatch", {id: local.id});
        prefetchNext();
        extendWithRadio();
        return;
      }
      id = await findRecording(item);
    }
    if (onlineNow !== selection) return;
    selection.videoId = id;
    rememberOnline(item);

    // Try Apple Music first if preferred
    if (preferAppleMusic && item.title && item.artist) {
      selection.useAppleMusic = true;
      appleMusicPlayback = {videoId: id, duration: 0, loading: true, position: 0, playing: false};
      playerBar();
      post("playAppleMusic", {id, title: item.title, artist: item.artist, durationMs: item.durationMs || 0});
      extendWithRadio();
      return;
    }

    post("playOnline", {id, history: rememberHistory()});
    prefetchNext();
    extendWithRadio();
  } catch (error) {
    if (onlineNow !== selection || passOver(error.problem)) return;
    onlinePlayback = {...onlinePlayback, loading: false, error: error.message};
    playerBar();
  }
}

// Find the next song and its stream once the current track starts.
async function prefetchNext() {
  const next = onlineQueue[onlineIndex + 1];
  if (!next) return;
  let id = videoID(next);
  if (!id) {
    if (localRecording(next)) return;
    try { id = await findRecording(next); } catch { return; }
    if (onlineQueue[onlineIndex + 1] !== next) return;
  }
  post("prefetchOnline", {id});
}

function resetOnlineSelection() {
  recordPlay(onlineNow);
  onlineNow = null;
  onlineQueue = [];
  onlineIndex = -1;
  onlinePlayback = {videoId: null, duration: 0, loading: false, position: 0};
  refreshOnlineSelection();
}

function toggleOnlineSelection() {
  autoplay.waiting = false;
  if (onlineNow?.localID && !onlinePlayback.error) {
    post("toggle");
  } else if (onlineNow?.useAppleMusic && appleMusicPlayback.videoId) {
    if (appleMusicPlayback.error) startOnlineItem(onlineNow.item);
    else post("toggleAppleMusic");
  } else if (onlineNow?.videoId) {
    post("toggleOnline");
  } else if (onlineNow && !onlinePlayback.loading) {
    startOnlineItem(onlineNow.item);
  }
}

function stepOnline(step) {
  const {position, seekAction} = playbackTimeline();
  if (step === -1 && position > 3) { post(seekAction, {value: 0}); return; }
  const index = onlineIndex + step;
  if (!onlineQueue[index]) return;
  onlineIndex = index;
  startOnlineItem(onlineQueue[index], step === 1);
}

function onlineCatalogueDuration() {
  if (onlineNow?.localID) return tracks.get(onlineNow.localID)?.duration || 0;
  return youtubeDurations.get(onlineNow?.videoId) || (onlineNow?.item.durationMs || 0) / 1000;
}

function onlineDuration() {
  return onlineCatalogueDuration() || onlinePlayback.duration || 0;
}

function refreshOnlineSelection() {
  for (const row of $("page").querySelectorAll(".provider-list [data-q]")) {
    row.closest(".row, .tile")?.classList.toggle("is-on", row.dataset.id === onlineNow?.key);
  }
  playerBar();
  queuePanel();
}

function renderAppleMusicPlayer() {
  const {playing, loading, error, quality, duration, source} = appleMusicPlayback;
  const isLibrary = source === "library";
  const isPreview = source === "preview";
  const item = onlineNow?.item;
  const image = item ? artImg(item.artwork, 544, false) : "";
  if ($("nArt").dataset.art !== image) { $("nArt").dataset.art = image; $("nArt").innerHTML = image || I.note; }
  $("nArt").parentElement.disabled = !item;
  $("nTitle").textContent = item?.title || (isLibrary ? "Music Library" : isPreview ? "Preview" : "Apple Music");
  const loadingText = isLibrary ? "Loading from library…" : isPreview ? "Loading preview…" : "Loading from Apple Music…";
  $("nArtist").textContent = error || (loading ? loadingText : item?.artist || "");
  $("nArtist").title = error || item?.artist || "";
  $("localSource").hidden = false;
  const sourceLabel = quality || (isLibrary ? "Library" : isPreview ? "Preview" : "Apple Music");
  $("localSource").textContent = sourceLabel;
  const sourceTitle = isLibrary ? "Audio from your Music library" : isPreview ? "Playing preview (subscribe for full song)" : "Audio from Apple Music";
  $("localSource").title = quality ? "Playing " + quality : sourceTitle;
  $("nSrc").hidden = true;
  $("nLove").hidden = true;
  $("pp").disabled = loading;
  $("pp").innerHTML = playing ? I.pause : I.play;
  $("pp").setAttribute("aria-label", error ? "Retry" : playing ? "Pause" : "Play");
  document.querySelector(".prev").disabled = onlineIndex < 0;
  document.querySelector(".next").disabled = onlineIndex + 1 >= onlineQueue.length;
  $("tEnd").textContent = fmt(duration);
  $("wave").tabIndex = duration ? 0 : -1;
  $("wave").closest(".seek").setAttribute("aria-disabled", !duration);
  drawWave();
}

function renderOnlinePlayer() {
  const {item} = onlineNow;
  const {playing, loading, error} = onlinePlayback;
  const image = artImg(item.artwork, 544, false);
  if ($("nArt").dataset.art !== image) { $("nArt").dataset.art = image; $("nArt").innerHTML = image || I.note; }
  $("nArt").parentElement.disabled = false;
  $("nTitle").textContent = item.title;
  $("nArtist").textContent = error || (loading ? "Loading audio…" : item.artist || "");
  $("nArtist").title = error || item.artist || "";
  $("localSource").hidden = false;
  $("localSource").textContent = onlineNow.localID ? providerNames.local : providerNames.youtube;
  $("localSource").title = onlineNow.localID ? "Audio from your imported music" : "Audio from YouTube Music";
  $("nSrc").hidden = true;
  $("nLove").hidden = true;
  $("pp").disabled = loading && !onlineNow.videoId;
  $("pp").innerHTML = playing || (loading && onlineNow.videoId) ? I.pause : I.play;
  $("pp").setAttribute("aria-label", error ? "Retry playback" : playing || loading ? "Pause" : "Play");
  document.querySelector(".prev").disabled = onlineIndex < 0;
  document.querySelector(".next").disabled = onlineIndex + 1 >= onlineQueue.length;
  $("tEnd").textContent = fmt(onlineDuration());
  $("wave").tabIndex = onlineDuration() ? 0 : -1;
  $("wave").closest(".seek").setAttribute("aria-disabled", !onlineDuration());
  drawWave();
}

function renderOnlineQueue() {
  const row = (item, index, current = false) => {
    const image = artImg(item.artwork, 240);
    return `<div class="row${current ? " is-on" : ""}"><button class="main" data-do="playOnlineQueued" data-index="${index}">
      <span class="cov album-art">${image || I.note}</span>
      <span class="two"><b class="ell">${esc(item.title)}</b><span class="ell">${esc(item.artist || "")}</span></span>
    </button></div>`;
  };
  const upcoming = onlineQueue.slice(onlineIndex + 1);
  $("qs").innerHTML = '<div class="ql">Now Playing</div>' + row(onlineNow.item, onlineIndex, true)
    + '<div class="ql">Up Next</div>' + (upcoming.length
      ? upcoming.map((item, index) => row(item, onlineIndex + index + 1)).join("") : blank("No songs in the queue."));
}

window.humUI.onlinePlayback = snapshot => {
  if (snapshot.videoId !== onlineNow?.videoId) {
    if (!onlineNow && snapshot.videoId) post("stopOnline");
    return;
  }
  if (!onlineNow) return;
  onlinePlayback = snapshot;
  if (snapshot.playing) passing.count = 0;
  if (snapshot.error && passOver(snapshot.problem)) return;
  playerBar();
};
window.humUI.youtubeMetadata = ({videoId, durationMs}) => {
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId) || !Number.isFinite(durationMs) || durationMs <= 0) return;
  if (youtubeDurations.size >= 256 && !youtubeDurations.has(videoId)) {
    youtubeDurations.delete(youtubeDurations.keys().next().value);
  }
  youtubeDurations.set(videoId, durationMs / 1000);
  if (onlineNow?.videoId === videoId) playerBar();
};
window.humUI.onlineEnded = ({videoId}) => onlineFinished(videoId, false);
window.humUI.localEnded = ({id}) => { if (onlineNow?.localID === id) songFinished(); };

function openCollection(item, radio = false) {
  const origin = view === "onlineCollection" ? collection?.origin || "home" : view;
  const request = {item, origin, query: $("q").value, radio, result: null};
  collection = request;
  view = "onlineCollection";
  queuePanel();
  renderPage();
  $("scroll").scrollTop = 0;
  loadCollection(request);
}

let roomKey = null;

function roomTrack() {
  if (onlineNow) {
    const item = onlineNow.item;
    const image = artImg(item.artwork, 1200, false);
    const playback = onlineNow.useAppleMusic ? appleMusicPlayback : onlinePlayback;
    // Match Android's catalogue duration. Use the player clock's duration only
    // when the catalogue didn't report a length and we're playing the full track.
    const duration = onlineCatalogueDuration() || (playback.source === "preview" ? 0 : playback.duration || 0);
    return {key: onlineNow.key + ":" + (onlineNow.videoId || ""), title: item.title, artist: item.artist || "", item,
      art: image || I.note,
      source: onlineNow.localID ? "Spotify pick · audio from this Mac"
        : item.provider === "spotify" ? "Spotify pick · audio from YouTube Music" : "YouTube Music",
      playing: playback.playing || playback.loading, videoId: onlineNow.videoId || videoID(item),
      seconds: Math.round(duration)};
  }
  const track = tracks.get(state.currentID);
  if (!track) return null;
  const album = albumFor(track);
  return {key: "local:" + track.id, title: track.title, artist: track.artist || "", track,
    album: album?.name, art: artContents(album), hue: artStyle(album),
    source: state.surroundMode ? `${state.sourceChannels} channels → Stereo · ${state.surroundMode === "front" ? "Front L/R" : "Downmix"}` : "On this Mac",
    playing: state.playing, seconds: Math.floor(track.duration || 0)};
}

function roomPage() {
  const now = roomTrack();
  roomKey = now?.key || null;
  if (!now) return title("Listening Room") + blank("Play a song to open the Listening Room.");
  // The song may not be on any list that is still on screen; its menu needs it here.
  if (onlineNow) onlineItems.set(onlineNow.key, onlineNow.item);
  const saveButton = now.track ? `<button class="heart" data-do="save" data-id="${esc(now.track.id)}" aria-pressed="${saved.has(now.track.id)}"
      aria-label="Save song">${saved.has(now.track.id) ? I.heartF : I.heart}</button>` : "";
  const moreButton = now.item && playable(now.item) ? `<button class="ib" data-do="onlineMenu" data-id="${esc(onlineNow.key)}" aria-label="More options" aria-haspopup="menu">${I.more}</button>`
    : now.track ? `<button class="ib" data-do="trackMenu" data-id="${esc(now.track.id)}" aria-label="More options" aria-haspopup="menu">${I.more}</button>` : "";
  return `<div class="room-stage"><div class="room-main">
      <div class="room-cover album-art" style="--hue:${now.hue ?? 312}">${now.art}</div>
      <div class="room-info">
        <div class="room-badge-bar"><span class="room-badge ell">${esc(now.source)}</span>
          ${now.track && state.surroundMode ? '<button class="link" data-do="surround">Switch</button>' : ""}</div>
        <div class="room-meta"><div class="ell" style="flex:1"><h1 class="ell" title="${esc(now.title)}">${esc(now.title)}</h1>
          <p class="ell">${esc([now.artist, now.album].filter(Boolean).join(" · "))}</p></div>${saveButton}${moreButton}</div>
        <div class="room-seek"><div class="room-wave" id="rWave" role="slider" tabindex="0" aria-label="Song position" aria-valuemin="0">
          <svg aria-hidden="true"><path id="rRest" stroke="var(--line-strong)" stroke-width="3" stroke-linecap="round" fill="none"/>
          <path id="rDone" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
          <circle id="rDot" r="5" fill="var(--ink)"/></svg></div>
          <div class="room-times"><span id="rNow">0:00</span><span id="rEnd">0:00</span></div></div>
        <div class="room-ctrl">
          ${now.track ? `<button class="ib" data-do="roomAlbum" aria-label="Open album" title="Open album">${I.disc}</button>` : "<span></span>"}
          <button class="ib" data-act="prev" aria-label="Previous song">${I.prev}</button>
          <button class="room-pp" id="roomPP" data-act="toggle" aria-label="${now.playing ? "Pause" : "Play"}">${now.playing ? I.pause : I.play}</button>
          <button class="ib" data-act="next" aria-label="Next song">${I.next}</button>
          <button class="ib" data-do="room" aria-label="Close Listening Room" title="Close">${I.x}</button>
        </div>
        <section class="room-next" id="roomNext" aria-label="Up next">${roomNext()}</section>
      </div>
    </div></div>`;
}

// The next three songs, beside the controls. Each row plays it from the queue, as the Queue panel does;
// the section hides while that panel is open so the same list never shows twice.
function roomNext() {
  const rows = onlineNow
    ? onlineQueue.slice(onlineIndex + 1, onlineIndex + 4).map((item, i) => ({do: "playOnlineQueued", id: "", index: onlineIndex + 1 + i,
      title: item.title, artist: item.artist || "", art: `<span class="cov album-art">${artImg(item.artwork, 240) || I.note}</span>`}))
    : state.queue.slice(0, 3).map((id, index) => tracks.get(id) && {do: "playQueued", id, index,
      title: tracks.get(id).title, artist: tracks.get(id).artist || "", art: albumArt(albumFor(tracks.get(id)), "cov")}).filter(Boolean);
  if (!rows.length) return "";
  return '<h2 class="room-cap">Up next</h2>' + rows.map(row => `<button class="room-next-row" data-do="${row.do}" data-id="${esc(row.id)}" data-index="${row.index}"
      aria-label="Play ${esc(row.title)}">${row.art}<span class="two"><b class="ell">${esc(row.title)}</b><span class="ell">${esc(row.artist)}</span></span></button>`).join("");
}

function syncRoom() {
  if (view !== "room") return;
  const now = roomTrack();
  if ((now?.key || null) !== roomKey) { renderPage(); return; }
  const next = $("roomNext"), upcoming = roomNext();
  if (next && next.dataset.html !== upcoming) { next.dataset.html = upcoming; next.innerHTML = upcoming; }
  const pp = $("roomPP");
  if (pp && now) {
    pp.innerHTML = now.playing ? I.pause : I.play;
    pp.setAttribute("aria-label", now.playing ? "Pause" : "Play");
  }
}

function editYouTubePlaylist(item = null) {
  const dialog = $("onlinePlaylistDialog");
  const form = $("onlinePlaylistForm");
  $("onlinePlaylistName").value = item?.title || "";
  $("onlinePlaylistMessage").textContent = "";
  $("onlinePlaylistTitle").textContent = item ? "Rename YouTube Music playlist" : "New YouTube Music playlist";
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    if (button.disabled) return;
    button.disabled = true;
    const name = $("onlinePlaylistName").value.trim();
    try {
      if (!name) throw new Error("Enter a playlist name.");
      const method = item ? "playlist-rename" : "playlist-create";
      await providerRequest("youtube", method, {id: item?.id || "", title: name});
      feedPages.delete("youtube:library");
      loadAccountPlaylists("youtube", true);
      if (item && collection?.item === item) { item.title = name; renderPage(); }
      if (view === "onlineLibrary") loadFeed("library");
      dialog.close();
    } catch (error) { $("onlinePlaylistMessage").textContent = error.message; }
    finally { button.disabled = false; }
  };
  dialog.showModal();
}

// Accounts that were connected when Hum last ran; they are checked again at launch.
function rememberLinked(provider, linked) {
  const next = new Set(preferences.linked || []);
  if (linked) next.add(provider); else next.delete(provider);
  preferences.linked = [...next];
  saveLibrary();
}

async function accountAction(provider, action, atLaunch = false) {
  accounts.set(provider, action === "verifyProvider" ? "Verifying…" : "Disconnecting…");
  if (view === "settings") renderPage();
  try {
    const result = await providerRequest(provider, "", {}, action);
    accounts.set(provider, result.name ? "Connected as " + result.name : "Disconnected");
    rememberLinked(provider, Boolean(result.name));
    if (atLaunch) {
      if (view === "settings") renderPage(); else sidebar();
      return;
    }
    for (const key of feedPages.keys()) if (key.startsWith(provider + ":")) feedPages.delete(key);
    accountPlaylists.delete(provider);
    // A fresh sign-in makes that account the catalogue for Home, Discover and Online Library.
    if (action === "verifyProvider" && result.name && (provider === "spotify" || onlineSource() === "local")) {
      setSettings({source: provider});
    }
    if (action === "disconnectProvider" && onlineSource() === provider) setSettings({source: "local"});
  } catch (error) { accounts.set(provider, error.message); }
  loadOnlineView(view);
  renderPage();
}

Object.assign(actions, {
  settingsSection: ({id}) => { settingsSection = id; renderPage(); },
  setAppearance: ({k, v}) => {
    if (k === "theme" && Object.hasOwn(appearanceThemes, v)) setSettings({theme: v});
    else if (k === "accent" && Object.hasOwn(accentSwatches, v)) setSettings({accent: v});
    else if (k === "palette" && Object.hasOwn(palettes, v)) setSettings({palette: v});
    else return;
    renderPage();
    $("page").querySelector(`[data-do="setAppearance"][data-k="${k}"][data-v="${v}"]`)?.focus({preventScroll: true});
  },
  authorizeAppleMusic: () => {
    post("checkAppleMusic");
  },
  setAudioSource: ({v}) => {
    setSettings({audioSource: v});
    renderPage();
  },
  connectProvider: ({id}) => {
    accounts.set(id, "Finish signing in in the " + providerNames[id] + " window.");
    if (view === "settings") renderPage();
    post("connectProvider", {provider: id});
  },
  verifyProvider: ({id}) => accountAction(id, "verifyProvider"),
  disconnectProvider: ({id}) => accountAction(id, "disconnectProvider"),
  importFolder: () => post("importFolder"),
  clearHistory: () => {
    recent = [];
    playedOnline.length = 0;
    preferences.playedOnline = playedOnline;
    playEvents.length = 0;
    preferences.playEvents = playEvents;
    personalRows.clear();
    saveLibrary();
    renderPage();
    notify("Listening history cleared.");
  },
  onlineSearch: searchOnline,
  reloadOnline: ({id, more}) => loadFeed(feedKey(onlineSource(), id), true, !!more),
  refreshFeed: ({id}) => {
    if (!["home", "discover"].includes(id)) return;
    mixRotation++;
    const entry = feedPages.get(onlineSource() + ":" + feedKey(onlineSource(), id));
    if (entry?.loading || personalRows.get(id)?.loading) return;
    // Marking the page stale refreshes it in place, keeping the current music on screen until the new picks arrive.
    if (entry) entry.at = 0;
    loadFeed(feedKey(onlineSource(), id));
    loadPersonal(id, true);
    loadAccountPlaylists(onlineSource(), true);
    renderPage();
  },
  reloadPlaylists: () => { loadAccountPlaylists(onlineSource(), true); sidebar(); },
  openOnlineItem: ({id}, element) => openOnlineItem(id, element),
  playOnlineQueued: ({index}) => {
    index = +index;
    if (index === onlineIndex) toggleOnlineSelection();
    else if (onlineQueue[index]) {
      onlineIndex = index;
      startOnlineItem(onlineQueue[index]);
    }
  },
  moreOnlineCollection: () => loadCollection(collection, !!collection.result),
  onlineRadio: ({id}) => {
    const item = onlineItems.get(id);
    if (item) openCollection({...item, title: item.title + " Radio"}, true);
  },
  onlineMenu: ({id}, element) => openOnlineMenu(element, id),
  onlinePlayNow: ({id}) => {
    const item = onlineItems.get(id);
    if (!item) return;
    onlineQueue = [item, ...onlineQueue.slice(onlineIndex + 1)];
    onlineIndex = 0;
    startOnlineItem(item);
  },
  onlinePlayNext: ({id}) => queueOnline(id, true),
  onlineAppend: ({id}) => queueOnline(id, false),
  onlineRate: async ({id, rating}) => {
    const videoId = videoID(onlineItems.get(id));
    if (!videoId || !["LIKE", "DISLIKE", "INDIFFERENT"].includes(rating)) return;
    try {
      const result = await providerRequest("youtube", "rate-song", {videoId, rating});
      if (!result.success) throw new Error("YouTube did not confirm the rating.");
      notify(rating === "LIKE" ? "Liked on YouTube Music" : rating === "DISLIKE" ? "Disliked on YouTube Music" : "Rating removed");
    } catch (error) { notify(error.message); }
  },
  onlineOpen: ({id}) => {
    const link = onlineLink(onlineItems.get(id));
    if (link) post("openLink", {url: link});
  },
  onlineCopy: async ({id}) => {
    const link = onlineLink(onlineItems.get(id));
    if (!link) return;
    try { await navigator.clipboard.writeText(link); }
    catch { post("copyText", {text: link}); }
    notify("Link copied");
  },
  newYouTubePlaylist: () => editYouTubePlaylist(),
  renameYouTubePlaylist: () => editYouTubePlaylist(collection?.item),
  closeOnlineCollection: () => {
    const origin = collection?.origin || "home";
    if (origin === "search") $("q").value = collection?.query || "";
    go(origin);
  }
});

document.addEventListener("change", event => {
  const key = event.target.dataset.setting;
  if (!key || !["source", "theme", "accent", "history", "autoplay"].includes(key)) return;
  if (key === "source") { actions.setSource({v: event.target.value}); return; }
  setSettings({[key]: ["history", "autoplay"].includes(key) ? event.target.checked : event.target.value});
});
$("q").addEventListener("keydown", event => {
  if (event.key === "Enter" && $("q").value.trim()) {
    event.preventDefault();
    searchOnline();
  }
});
$("q").addEventListener("input", () => {
  clearTimeout(searchTimer);
  if ($("q").value.trim() && onlineSource() !== "local") {
    searchTimer = setTimeout(() => { if (view === "search") searchOnline(); }, 450);
  }
});

$("win").insertAdjacentHTML("beforeend", `
  <dialog id="onlinePlaylistDialog" aria-labelledby="onlinePlaylistTitle">
    <h2 id="onlinePlaylistTitle"></h2>
    <form id="onlinePlaylistForm">
      <label>Playlist name<input id="onlinePlaylistName" required maxlength="150"></label>
      <p id="onlinePlaylistMessage" role="status"></p>
      <div class="btns"><button class="btn" type="submit">Save</button></div>
    </form>
  </dialog>`);

applyAppearance();
loadOnlineView(view);
renderPage();
playerBar();
// Sign-ins are kept by the Mac between launches; show them as connected again without a prompt.
post("checkAppleMusic", {silent: true});
for (const provider of new Set([...(preferences.linked || []), onlineSource()])) {
  if (provider !== "local" && providerNames[provider]) accountAction(provider, "verifyProvider", true);
}

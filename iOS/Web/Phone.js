"use strict";

// The iPhone layout. Everything Hum does (queue, library, accounts, feeds, radio) comes from Hum.js and
// Providers.js, shared with the Mac app. This file replaces the functions that draw the Mac's window
// (sidebar, Listening Room, queue panel) with a tab bar, a mini player and a full-screen player.

/* ---------- pages ---------- */
I.library = P('<path d="M5 4.5v15M10 4.5v15M14.6 5.2l4.6 14"/>');
const tabItems = [["home", "Home", "home"], ["discover", "Discover", "compass"], ["search", "Search", "search"], ["library", "Library", "library"]];
Object.assign(labels, {playlists: "Playlists", saved: "Liked", recent: "History", onlineLibrary: "All"});
const librarySections = () => [...(onlineSource() === "local" ? [] : ["onlineLibrary"]), "playlists", "saved", "songs", "albums", "artists", "recent"];
const allLibraryViews = ["onlineLibrary", "playlists", "saved", "songs", "albums", "artists", "recent"];
let librarySection = "playlists";
const isDetail = destination => ["settings", "onlineCollection"].includes(destination) || /^(album|artist|playlist):/.test(destination);

/** Where Back returns to: each page left for a page inside it, with its place in the list. */
const trail = [];
const place = () => ({view, query: $("q").value, scrollTop: $("scroll").scrollTop, collection});

function currentTab() {
  const root = isDetail(view) ? trail.find(at => !isDetail(at.view))?.view : view;
  return allLibraryViews.includes(root) ? "library" : tabItems.some(([id]) => id === root) ? root : "home";
}

const macGo = go;
go = function (destination, restore = null) {
  closePlayer();
  if (!isDetail(destination)) trail.length = 0;
  else if (destination !== view) trail.push(place());
  if (allLibraryViews.includes(destination)) librarySection = destination;
  macGo(destination, restore);
};

const macOpenCollection = openCollection;
openCollection = function (item, radio = false) {
  closePlayer();
  trail.push(place());
  macOpenCollection(item, radio);
};

function goBack() {
  const at = trail.pop();
  if (!at) { go("home"); return; }
  if (at.view === "onlineCollection") {
    collection = at.collection;
    view = at.view;
    renderPage();
    $("scroll").scrollTop = at.scrollTop;
    return;
  }
  if (isDetail(at.view)) { macGo(at.view, at); return; }
  go(at.view, at);
}

const libraryHead = () => `<div class="head"><h1>Library</h1><button class="ib" data-do="import" aria-label="Import audio files">${I.plus}</button></div>
  <div class="chips" role="tablist" aria-label="Library section">${librarySections().map(id =>
    `<button class="chip" data-do="go" data-id="${id}" role="tab" aria-selected="${view === id}">${labels[id]}</button>`).join("")}</div>`;

// Inside Library the heading and chips stay put, so each section only adds its own note, if it has one.
let insideLibrary = false;
const macTitle = title;
title = (name, subtitle = "") => insideLibrary ? (subtitle ? `<p class="count">${esc(subtitle)}</p>` : "") : macTitle(name, subtitle);

function playlistsPage() {
  const source = onlineSource();
  if (source === "local") {
    return `<div class="btns">${button("newPlaylist", "New Playlist", "plus")}</div>` + (playlists.length
      ? `<div class="list">${playlists.map(item => {
        const first = item.ids.map(id => tracks.get(id)).find(Boolean);
        return `<div class="row"><button class="main" data-do="go" data-id="${esc("playlist:" + item.id)}">${albumArt(first && albumFor(first), "cov")}
          <span class="two"><b class="ell">${esc(item.name)}</b><span class="ell">${count(item.ids.length, "song")}</span></span></button></div>`;
      }).join("")}</div>` : blank("Playlists you make will appear here."));
  }
  loadAccountPlaylists(source);
  const entry = accountPlaylists.get(source);
  const rows = entry?.items?.length ? providerRows(source, entry.items)
    : entry?.loading ? blank("Loading playlists…")
    : entry?.error ? blank(entry.error) + `<div class="btns">${button("reloadPlaylists", "Try Again", "refresh")}${button("openAccounts", "Open Accounts", "person")}</div>` : blank("Your playlists will appear here.");
  return (source === "youtube" && !entry?.error ? `<div class="btns">${button("newYouTubePlaylist", "New Playlist", "plus")}</div>` : "") + rows;
}

const macPage = page;
page = function () {
  if (!allLibraryViews.includes(view)) return macPage();
  insideLibrary = true;
  try { return libraryHead() + (view === "playlists" ? playlistsPage() : macPage()); }
  finally { insideLibrary = false; }
};

const macHome = home;
home = function () {
  if (onlineSource() !== "local" || state.tracks.length) return macHome();
  return title("Home") + `<section class="welcome"><h2>Bring your music into Hum</h2>
    <p>Browse YouTube Music right away, sign in for your own library, or import audio files from this iPhone.</p>
    <div class="btns">${button("setSource", "Browse YouTube Music", "compass", 'data-v="youtube"', true)}
      ${button("openAccounts", "Sign in to YouTube or Spotify", "person")}
      ${button("import", "Import from Files", "plus")}</div></section>`;
};

const macOnlineCollectionPage = onlineCollectionPage;
onlineCollectionPage = function () {
  const html = macOnlineCollectionPage();
  const items = collection?.result?.items || collection?.result?.tracks || [];
  return items.some(playable) ? html.replace('<div class="list', `<div class="btns">${button("playCollection", "Play", "play", "", true)}</div><div class="list`) : html;
};

const macSearchView = searchView;
searchView = function () {
  return $("q").value.trim() ? macSearchView()
    : title("Search") + blank(onlineSource() === "local" ? "Search the music on this iPhone, or look it up on YouTube Music."
      : `Search ${providerNames[searchProvider()]} and the music on this iPhone.`);
};
// Clearing the field stays in the Search tab.
searchCleared = () => { onlineSearch = null; renderPage(); };

const macRenderPage = renderPage;
renderPage = function () {
  macRenderPage();
  $("page").classList.toggle("library", allLibraryViews.includes(view));
  $("win").dataset.page = isDetail(view) ? "detail" : view === "search" ? "search" : "root";
  $("win").classList.toggle("in-settings", view === "settings");
  // Each drawing starts the row of chips at its left end; bring the chosen one back into sight.
  const chosen = $("page").querySelector('.chips [aria-selected="true"], .stabs [aria-selected="true"]');
  if (chosen) chosen.parentElement.scrollLeft = chosen.offsetLeft - (chosen.parentElement.clientWidth - chosen.offsetWidth) / 2;
};

longLists.rowHeight = 60; // As .long-list in Phone.css.

/* ---------- tab bar ---------- */
$("navs").innerHTML = tabItems.map(([id, label, icon]) =>
  `<button class="tab" data-do="tab" data-id="${id}">${I[icon]}<span>${label}</span></button>`).join("");

let drawnPlaylists = null;
sidebar = function () {
  const current = currentTab();
  $("navs").style.setProperty("--tab", tabItems.findIndex(([id]) => id === current));
  for (const tab of $("navs").children) {
    if (tab.dataset.id === current) tab.setAttribute("aria-current", "page"); else tab.removeAttribute("aria-current");
  }
  // The shared playlist loader calls this when an account's playlists arrive.
  const items = accountPlaylists.get(onlineSource());
  const now = items && (!items.loading || items.items.length) ? items.items : null; // A long list arrives in parts.
  if (view === "playlists" && now && now !== drawnPlaylists) { drawnPlaylists = now; renderPage(); }
};

/* ---------- mini player and full player ---------- */
let playerOpen = false;
// The page behind the open player is out of reach for VoiceOver and keyboards, as it is for a finger.
const coverPage = covered => { for (const part of document.querySelectorAll(".top, #scroll, #dock")) part.inert = covered; };
renderVolume = () => {};
setRoomStack = () => {};

function openPlayer() {
  if (playerOpen || !roomTrack()) return;
  document.activeElement?.blur();
  playerOpen = true;
  const sheet = $("player");
  sheet.style.transform = "";
  sheet.inert = false;
  coverPage(true);
  $("win").classList.add("player-open");
  syncRoom();
  queuePanel();
}

function closePlayer() {
  if (!playerOpen) return;
  playerOpen = false;
  $("player").style.transform = "";
  $("player").inert = true;
  coverPage(false);
  $("win").classList.remove("player-open");
  queueOpen = false;
  $("win").classList.remove("q-open");
}

const setHTML = (element, html) => {
  if (element.dataset.html === html) return;
  element.dataset.html = html;
  element.innerHTML = html;
};

syncRoom = function () {
  const now = roomTrack();
  $("win").classList.toggle("has-track", !!now);
  if (!now) { closePlayer(); return; }
  setHTML($("plCover"), now.art);
  $("plCover").style.setProperty("--hue", now.hue ?? 312);
  $("plFrom").textContent = now.source;
  $("plTitle").textContent = now.title;
  const playback = onlineNow ? onlinePlayback : null;
  $("plArtist").textContent = playback?.error || (playback?.loading ? "Loading audio…" : [now.artist, now.album].filter(Boolean).join(" · "));
  $("plArtist").classList.toggle("problem", !!(playback?.error || (!playback && state.error)));
  setHTML($("plSave"), now.track ? `<button class="heart" data-do="save" data-id="${esc(now.track.id)}" aria-label="Save song"
    aria-pressed="${saved.has(now.track.id)}">${saved.has(now.track.id) ? I.heartF : I.heart}</button>` : "");
  setHTML($("plMore"), `<button class="ib" data-do="${now.track ? "trackMenu" : "onlineMenu"}" data-id="${esc(now.track ? now.track.id : onlineNow.key)}"
    aria-label="More options" aria-haspopup="menu">${I.more}</button>`);
};

const macPlayerBar = playerBar;
playerBar = function () {
  macPlayerBar();
  setHTML($("plPlay"), $("pp").innerHTML);
  $("plPlay").setAttribute("aria-label", $("pp").getAttribute("aria-label"));
  $("plPlay").disabled = $("pp").disabled;
  $("plPrev").disabled = document.querySelector(".prev").disabled;
  $("plNext").disabled = document.querySelector(".next").disabled;
};

queuePanel = function (open = isQueueOpen()) {
  $("win").classList.toggle("q-open", open);
  $("bQ").setAttribute("aria-expanded", open);
  if (!playerOpen) { $("qs").dataset.shown = ""; return; }
  animateRows($("qs"), () => onlineNow ? renderOnlineQueue() : localQueue());
  $("qs").dataset.shown = "1";
  const waiting = onlineNow ? onlineQueue.length - onlineIndex - 1 : state.queue.length;
  setHTML($("bQ"), `<h2>Up next</h2><span>${waiting > 0 ? count(waiting, "song") : ""}</span>${I.chev}`);
};
const macLocalQueue = localQueue;
localQueue = function () {
  macLocalQueue();
  // With nothing queued, the player goes on to the next song in the library.
  if (!state.queue.length && state.tracks.length > 1) $("qs").querySelector(".empty").textContent = "Hum plays on through your library.";
};
$("queue").querySelector("h2").remove();
$("plPrev").innerHTML = I.prev;
$("plNext").innerHTML = I.next;

/* ---------- seeking ---------- */
// A finger covers the line, so it previews the new place and the song moves there on release.
let scrub = null;
const macTimeline = playbackTimeline;
playbackTimeline = function () {
  const timeline = macTimeline();
  return scrub ? {...timeline, position: scrub.fraction * timeline.duration} : timeline;
};
const macPublishNowPlaying = publishNowPlaying;
publishNowPlaying = () => { if (!scrub) macPublishNowPlaying(); };
seekPointer = function (event, wave) {
  const {left, width} = wave.getBoundingClientRect();
  if (!macTimeline().duration || !width) return;
  clearTimeout(scrub?.timer);
  scrub = {fraction: Math.max(0, Math.min(1, (event.clientX - left) / width))};
  wave.classList.add("held");
  drawWave();
};
for (const type of ["pointerup", "pointercancel"]) $("rWave").addEventListener(type, () => {
  $("rWave").classList.remove("held");
  if (!scrub || scrub.timer) return;
  const {duration, seekAction} = macTimeline();
  if (type === "pointerup") post(seekAction, {value: scrub.fraction * duration});
  // Hold the new place until the player reports it, so the line does not jump back for a moment.
  scrub.timer = setTimeout(() => { scrub = null; drawWave(); }, type === "pointerup" ? 450 : 0);
});

/* ---------- gestures ---------- */
/** Follow one finger on `area` (outside its buttons unless `buttons`), then report how far it went. */
function drag(area, {move, end, buttons = false}) {
  let from = null, dragged = false;
  area.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !buttons && event.target.closest("button")) return;
    from = {x: event.clientX, y: event.clientY, at: event.timeStamp, id: event.pointerId};
    dragged = false;
  });
  area.addEventListener("pointermove", event => {
    if (!from || event.pointerId !== from.id) return;
    const dx = event.clientX - from.x, dy = event.clientY - from.y;
    if (!dragged && Math.hypot(dx, dy) < 8) return;
    if (!dragged) { dragged = true; area.setPointerCapture(event.pointerId); }
    move?.(dx, dy);
  });
  const finish = event => {
    if (!from || event.pointerId !== from.id) return;
    const dx = event.clientX - from.x, dy = event.clientY - from.y;
    const speed = dy / Math.max(1, event.timeStamp - from.at);
    from = null;
    if (dragged) end(event.type === "pointercancel" ? 0 : dx, event.type === "pointercancel" ? 0 : dy, event.type === "pointercancel" ? 0 : speed);
  };
  area.addEventListener("pointerup", finish);
  area.addEventListener("pointercancel", finish);
  // A swipe that began on a button is not also a tap on it.
  area.addEventListener("click", event => { if (dragged) { dragged = false; event.stopPropagation(); event.preventDefault(); } }, true);
}

for (const area of document.querySelectorAll("#player [data-drag]")) drag(area, {
  move: (dx, dy) => {
    $("player").classList.add("dragging");
    $("player").style.transform = `translateY(${Math.max(0, dy)}px)`;
  },
  end: (dx, dy, speed) => {
    $("player").classList.remove("dragging");
    $("player").style.transform = "";
    if (dy > 130 || dy > 40 && speed > .5) closePlayer();
    else if (dy < -50 && !queueOpen) setQueueOpen(true);
  }
});

drag($("mini"), {
  buttons: true,
  move: dx => { $("mini").style.setProperty("--dx", dx * .35 + "px"); },
  end: (dx, dy) => {
    $("mini").style.removeProperty("--dx");
    if (dy < -36 && Math.abs(dy) > Math.abs(dx)) openPlayer();
    else if (dx < -56 && !document.querySelector(".next").disabled) actions.next();
    else if (dx > 56 && !document.querySelector(".prev").disabled) actions.prev();
  }
});

// Pull down at the top of Home or Discover to refresh, and swipe in from the left edge to go back.
let touch = null;
$("scroll").addEventListener("touchstart", event => {
  const {clientX: x, clientY: y} = event.touches[0];
  touch = {x, y, pull: canPull() && $("scroll").scrollTop <= 0, edge: x < 24 && trail.length > 0, distance: 0};
}, {passive: true});
$("scroll").addEventListener("touchmove", event => {
  if (document.activeElement === $("q")) $("q").blur();
  if (!touch?.pull) return;
  touch.distance = event.touches[0].clientY - touch.y;
  showPull(Math.max(0, touch.distance - 12) / pullThreshold);
}, {passive: true});
$("scroll").addEventListener("touchend", event => {
  const from = touch;
  touch = null;
  if (!from) return;
  const {clientX: x, clientY: y} = event.changedTouches[0];
  if (from.edge && x - from.x > 80 && Math.abs(y - from.y) < 60) { goBack(); return; }
  if (!from.pull) return;
  if (from.distance - 12 >= pullThreshold && canPull()) pullRefresh(); else showPull(0);
}, {passive: true});
$("scroll").addEventListener("touchcancel", () => { if (touch?.pull) showPull(0); touch = null; }, {passive: true});

$("q").addEventListener("keydown", event => { if (event.key === "Enter") $("q").blur(); });

/* ---------- actions ---------- */
const macTrackMenu = openTrackMenu;
openTrackMenu = function (element, id) {
  macTrackMenu(element, id);
  const on = saved.has(id);
  $("pop").querySelector(".mi")?.insertAdjacentHTML("beforebegin",
    `<button class="mi" data-do="save" data-id="${esc(id)}" role="menuitem">${on ? I.heartF : I.heart}<span>${on ? "Remove from Liked" : "Like"}</span></button>`);
};

Object.assign(actions, {
  back: goBack,
  closeOnlineCollection: goBack,
  nowAlbum: openPlayer,
  room: () => playerOpen ? closePlayer() : openPlayer(),
  openPlayer,
  closePlayer,
  tab: ({id}) => {
    const destination = id !== "library" ? id : librarySections().includes(librarySection) ? librarySection : "playlists";
    if (view === destination && !playerOpen) { $("scroll").scrollTo({top: 0, behavior: "smooth"}); if (id === "search") $("q").focus(); return; }
    if (id !== "search") $("q").value = "";
    go(destination);
    if (id === "search") $("q").focus();
  },
  // The same as tapping its first song: the rest of the list follows.
  playCollection: () => [...$("page").querySelectorAll('.row [data-do="openOnlineItem"]')]
    .find(row => playable(onlineItems.get(row.dataset.id)))?.click(),
  openAccounts: () => { settingsSection = "accounts"; go("settings"); }
});

/* ---------- appearance ---------- */
// The screen behind the page (rubber-banding, the keyboard's edge) takes the palette's colour too.
const macApplyAppearance = applyAppearance;
applyAppearance = function () {
  macApplyAppearance();
  post("canvas", {color: palettes[palettePreset()][shownTheme()].canvas});
};
systemLight.addEventListener("change", () => { if (settings.theme === "system") applyAppearance(); });

// The Mac refreshes playlists and stale feeds when its window comes to the front; here it is the app returning.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  window.dispatchEvent(new Event("focus"));
  loadOnlineView(view);
});

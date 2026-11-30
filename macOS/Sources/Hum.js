"use strict";

const post = (action, payload = {}) => {
  if (["play", "playQueued"].includes(action) && onlineNow) {
    resetOnlineSelection();
    post("stopOnline");
  }
  window.webkit.messageHandlers.hum.postMessage({action, ...payload});
};
const storageKey = "hum-library";
let preferences = {};
try { preferences = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch {}
const saved = new Set(preferences.saved || []);
let recent = preferences.recent || [];
let playlists = preferences.playlists || [];
function saveLibrary() {
  try { localStorage.setItem(storageKey, JSON.stringify({...preferences, saved: [...saved], recent, playlists})); } catch {}
}

let state = {tracks: [], queue: [], currentID: null, position: 0, volume: 1, playing: false, error: null};
let onlineNow = null;
let onlinePlayback = {videoId: null, duration: 0, position: 0, loading: false};
let tracks = new Map();
let albums = new Map();
let view = "home";
let returnView = "home";
let queueOpen = false;
let draggedIndex = null;
let queueFocusIndex = null;
const labels = {home: "Home", discover: "Discover", recent: "Recently Played", saved: "Saved",
  albums: "Albums", artists: "Artists", songs: "Songs", settings: "Settings", onlineLibrary: "Online Library"};
const icons = {home: "home", discover: "compass", recent: "spark", saved: "heart", albums: "disc",
  artists: "person", songs: "note", settings: "sliders", onlineLibrary: "disc"};
const albumKey = track => JSON.stringify([track.album || (track.artist ? "Singles" : track.title), track.albumArtist || track.artist]);
const title = (name, subtitle = "") => `<div class="head"><h1>${esc(name)}</h1>${subtitle ? `<p>${esc(subtitle)}</p>` : ""}</div>`;
const section = (name, contents) => `<section class="sec"><div class="sh"><h2>${esc(name)}</h2></div>${contents}</section>`;
const back = `<button class="back" data-do="back">${I.back}Back</button>`;
const count = (n, kind) => n + " " + kind + (n === 1 ? "" : "s");
const button = (action, name, icon, extra = "", hot = false) =>
  `<button class="btn${hot ? " hot" : ""}" data-do="${action}" ${extra}>${I[icon] || ""}${esc(name)}</button>`;
const importButton = button("import", "Import Audio", "plus", "", true);
const albumFor = track => albums.get(albumKey(track));

function artContents(album) {
  const image = album?.artwork;
  return typeof image === "string" && /^data:image\/(?:png|jpeg|webp|gif);base64,/.test(image)
    ? `<img src="${esc(image)}" alt="">` : I.note;
}

function artStyle(album) {
  return [...(album?.name || "Hum")].reduce((hash, char) => (hash * 31 + char.codePointAt(0)) % 360, 0);
}

function albumArt(album, cls = "") {
  return `<span class="album-art ${cls}" style="--hue:${artStyle(album)}">${artContents(album)}</span>`;
}

function albumTile(album) {
  const active = album.ids.includes(state.currentID);
  return `<div class="tile${active ? " is-on" : ""}"><div class="art">
    <button class="open album-art" style="--hue:${artStyle(album)}" data-do="go" data-id="${esc("album:" + album.key)}"
      aria-label="${esc("Open " + album.name)}">${artContents(album)}</button>
    <button class="pl" data-do="playAlbum" data-id="${esc(album.key)}"
      aria-label="${esc((active && state.playing ? "Pause " : "Play ") + album.name)}">${active && state.playing ? I.pause : I.play}</button>
    </div><div class="cap"><b class="ell">${esc(album.name)}</b><span class="ell">${esc(album.artist)}</span></div></div>`;
}

function gallery(items, style = "shelf") {
  return `<div class="${style}">${items.map(albumTile).join("")}</div>`;
}

function trackRow(track, index, options = {}) {
  const isQueued = options.queue;
  const isCurrent = state.currentID === track.id;
  const a = albumFor(track);
  return `<div class="row${isCurrent ? " is-on" : ""}" ${isQueued ? `draggable="true" data-index="${index}"` : ""}>
    ${options.number ? `<span class="n">${index + 1}</span>` : ""}
    <button class="main" data-do="${isQueued ? "playQueued" : "play"}" data-id="${esc(track.id)}" data-index="${index}">
      ${albumArt(a, "cov")}<span class="two"><b class="ell">${esc(track.title)}</b>
      <span class="ell">${esc(track.artist)}</span></span>
    </button>
    ${isQueued
      ? `<button class="ib act" data-do="remove" data-index="${index}" aria-label="Remove from Up Next">${I.x}</button>`
      : `<button class="heart act" data-do="save" data-id="${esc(track.id)}" aria-label="Save song" aria-pressed="${saved.has(track.id)}">${saved.has(track.id) ? I.heartF : I.heart}</button>
         <button class="ib act" data-do="${options.playlist ? "removePlaylistTrack" : "trackMenu"}" data-id="${esc(track.id)}"
           aria-label="${options.playlist ? "Remove from playlist" : "More options for " + esc(track.title)}" aria-haspopup="${options.playlist ? "false" : "menu"}">${options.playlist ? I.x : I.more}</button>`}
    <span class="dur">${fmt(track.duration)}</span></div>`;
}

function list(ids, playlist = false) {
  return `<div class="list compact">${ids.map(id => tracks.get(id)).filter(Boolean)
    .map((track, i) => trackRow(track, i, {number: true, playlist})).join("")}</div>`;
}

function blank(message) {
  return `<div class="empty">${esc(message)}</div>`;
}

function home() {
  if (onlineSource() !== "local") return onlinePage("home", "Home");
  if (!state.tracks.length) {
    return title("Home") + `<section class="empty-home"><div>
      <h2>Bring your music into Hum</h2><p>Import audio files from your Mac to start listening.</p>
      ${importButton}</div></section>`;
  }
  const newest = [...albums.values()].reverse();
  const recentIDs = recent.filter(id => tracks.has(id)).slice(0, 6);
  return title("Home", "On this Mac")
    + section("Recently Added", gallery(newest.slice(0, 7), newest.length >= 5 ? "wall" : "shelf"))
    + (recentIDs.length ? section("Jump Back In", list(recentIDs)) : "")
    + section("Songs", list(state.tracks.slice(-8).reverse().map(track => track.id)));
}

function discover() {
  if (onlineSource() !== "local") return onlinePage("discover", "Discover");
  const heard = new Set(recent.map(id => tracks.has(id) ? albumKey(tracks.get(id)) : null));
  const all = [...albums.values()];
  const first = all.filter(album => !heard.has(album.key)).slice(0, 12);
  const last = recent.map(id => tracks.get(id)).find(Boolean);
  const related = last?.artist ? all.filter(album => album.artist === last.artist && album.key !== albumKey(last)) : [];
  return title("Discover", "From your library")
    + (related.length ? section("More by " + last.artist, gallery(related)) : "")
    + (first.length ? section("Albums You Haven’t Played", gallery(first)) : "")
    + (!related.length && !first.length ? blank("Your library has no unplayed albums.") : "");
}

function albumView(album) {
  if (!album) return title("Album") + blank("This album could not be found.");
  return back + `<div class="hero">${albumArt(album)}<div><h1>${esc(album.name)}</h1>
    <p><b>${esc(album.artist)}</b></p><p>${count(album.ids.length, "song")}</p>
    <div class="btns">${button("playAlbum", "Play", "play", `data-id="${esc(album.key)}"`, true)}
    ${button("queueAlbum", "Add to Queue", "plus", `data-id="${esc(album.key)}"`)}</div>
    </div></div>` + list(album.ids);
}

function artistView(name) {
  const items = [...albums.values()].filter(a => a.artist === name);
  return back + title(name) + gallery(items) + section("Songs", list(
    state.tracks.filter(t => t.artist === name || t.albumArtist === name).map(t => t.id)
  ));
}

function playlistView(id) {
  const playlist = playlists.find(item => item.id === id);
  if (!playlist) return title("Playlist") + blank("This playlist could not be found.");
  const ids = playlist.ids.filter(trackID => tracks.has(trackID));
  return title(playlist.name, count(ids.length, "song"))
    + (ids.length ? `<div class="btns">${button("playPlaylist", "Play", "play", `data-id="${id}"`, true)}</div>`
      + list(ids, true) : blank("Use a song’s + menu to add it to this playlist."));
}

function searchView() {
  const query = $("q").value.trim().toLocaleLowerCase();
  const matches = (...values) => values.some(value => value?.toLocaleLowerCase().includes(query));
  const matchingAlbums = [...albums.values()].filter(a => matches(a.name, a.artist));
  const matchingSongs = state.tracks.filter(t => matches(t.title, t.artist, t.album));
  return title("Search")
    + button("onlineSearch", "Search " + providerNames[searchProvider()], "search")
    + onlineSearchResults(query)
    + (matchingAlbums.length ? section("Albums", gallery(matchingAlbums)) : "")
    + (matchingSongs.length ? section("Songs", list(matchingSongs.map(t => t.id))) : "")
    + (!matchingAlbums.length && !matchingSongs.length ? blank("No matches in your library.") : "");
}

function page() {
  if (view.startsWith("album:")) return albumView(albums.get(view.slice(6)));
  if (view.startsWith("artist:")) return artistView(view.slice(7));
  if (view.startsWith("playlist:")) return playlistView(view.slice(9));
  switch (view) {
    case "settings": return settingsPage();
    case "room": return roomPage();
    case "onlineLibrary": return onlinePage("library", "Online Library");
    case "onlineCollection": return onlineCollectionPage();
    case "home": return home();
    case "discover": return discover();
    case "search": return searchView();
    case "albums": case "artists": case "songs": case "recent": case "saved":
      if (onlineSource() !== "local") return onlinePage(view, labels[view]) + localShelf(view);
      return localLibrary(view);
    default: return localLibrary(view);
  }
}

function localShelf(which) {
  if (which === "songs") return state.tracks.length ? section("On this Mac", list(state.tracks.map(t => t.id))) : "";
  if (which === "albums") return albums.size ? section("On this Mac", gallery([...albums.values()])) : "";
  return "";
}

function localLibrary(which) {
  switch (which) {
    case "albums": return title("Albums", count(albums.size, "album"))
      + (albums.size ? gallery([...albums.values()]) : blank("Import audio to see your albums here."));
    case "artists": {
      const artists = [...new Set([...albums.values()].map(a => a.artist))].sort();
      if (!artists.length) return title("Artists") + blank("Import audio to see your artists here.");
      return title("Artists") + `<div class="artists">${artists.map(name => {
        const a = [...albums.values()].find(item => item.artist === name);
        return `<button class="artist" data-do="go" data-id="${esc("artist:" + name)}">${albumArt(a)}
          <b class="ell">${esc(name)}</b></button>`;
      }).join("")}</div>`;
    }
    case "recent": {
      const ids = recent.filter(id => tracks.has(id));
      return title("Recently Played") + (ids.length ? list(ids) : blank("Recently played songs will appear here."));
    }
    case "saved": {
      const ids = [...saved].filter(id => tracks.has(id));
      return title("Saved") + (ids.length ? list(ids) : blank("Save songs with the heart button."));
    }
    default: return title("Songs", count(state.tracks.length, "song"))
      + (state.tracks.length ? list(state.tracks.map(t => t.id)) : blank("Import audio to see your songs here."));
  }
}

function nav(id, label, icon) {
  return `<button class="nav" data-do="go" data-id="${esc(id)}" ${view === id ? 'aria-current="page"' : ""}>
    ${I[icon] || ""}<span class="t ell">${esc(label)}</span></button>`;
}

function sidebar() {
  const navItem = id => nav(id, labels[id], icons[id]);
  $("navs").innerHTML = navItem("home") + '<div class="grp">Explore</div>' + navItem("discover") + navItem("recent")
    + (onlineSource() === "local" ? "" : navItem("onlineLibrary"))
    + '<div class="grp">Library</div>' + ["saved", "albums", "artists", "songs"].map(navItem).join("")
    + `<button class="nav" data-do="import">${I.plus}Import Audio</button>`
    + '<div class="grp">Playlists</div>' + (playlistNav() ?? (playlists.map(p => nav("playlist:" + p.id, p.name, "note")).join("")
    + `<button class="nav" data-do="newPlaylist">${I.plus}New Playlist</button>`))
    + `<div class="settings-nav">${navItem("settings")}</div>`;
  const source = onlineSource();
  document.querySelector(".prov").innerHTML = `<p class="lbl">Music from</p>
    <div class="seg" role="group" aria-label="Recommendation source">${[["youtube", "YouTube"], ["spotify", "Spotify"], ["local", "Mac"]]
      .map(([id, name]) => `<button data-do="setSource" data-v="${id}" aria-pressed="${source === id}">${name}</button>`).join("")}</div>
    <p class="hint">${source === "local" ? "Your imported music." : "Your " + providerNames[source] + " library. Audio plays from YouTube Music."}</p>`;
}

function renderPage() {
  const error = state.error ? `<div class="error" role="status">${esc(state.error)}</div>` : "";
  onlineItems.clear();
  $("page").classList.toggle("room-page", view === "room");
  $("page").innerHTML = error + page();
  $("bLyr").setAttribute("aria-pressed", view === "room");
  sidebar();
}

function go(destination) {
  if (destination !== "search") $("q").value = "";
  if (destination !== view && !destination.startsWith("album:") && !destination.startsWith("artist:") && destination !== "search" && destination !== "room") {
    returnView = destination;
  }
  view = destination;
  loadOnlineView(destination);
  renderPage();
  $("scroll").scrollTop = 0;
}

function queuePanel(open = queueOpen) {
  queueOpen = open;
  $("win").classList.toggle("q-open", open);
  $("bQ").setAttribute("aria-pressed", open);
  if (!open) return;
  if (onlineNow) {
    renderOnlineQueue();
    return;
  }
  const track = tracks.get(state.currentID);
  $("qs").innerHTML = (track ? `<div class="ql">Now Playing</div>
    <div class="row is-on"><div class="main">${albumArt(albumFor(track), "cov")}
      <span class="two"><b class="ell">${esc(track.title)}</b><span class="ell">${esc(track.artist)}</span></span>
    </div></div>` : "")
    + `<div class="ql">Up Next${state.queue.length ? '<button data-do="clear">Clear</button>' : ""}</div>`
    + (state.queue.length ? state.queue.map((id, i) => tracks.has(id) ? trackRow(tracks.get(id), i, {queue: true}) : "").join("")
      : blank("No songs in the queue."));
  if (queueFocusIndex !== null) {
    $("qs").querySelector(`[data-do="playQueued"][data-index="${queueFocusIndex}"]`)?.focus();
    queueFocusIndex = null;
  }
}

function drawWave() {
  const track = tracks.get(state.currentID);
  const useAppleMusic = onlineNow?.useAppleMusic && typeof appleMusicPlayback !== "undefined" && appleMusicPlayback.videoId;
  const duration = useAppleMusic ? appleMusicPlayback.duration : (onlineNow ? onlineDuration() : track?.duration || 0);
  const position = useAppleMusic ? appleMusicPlayback.position : (onlineNow ? onlinePlayback.position : state.position);
  const playing = useAppleMusic ? appleMusicPlayback.playing : (onlineNow ? onlinePlayback.playing : state.playing);
  const width = $("wave").clientWidth;
  const x = duration ? Math.max(0, Math.min(1, position / duration)) * width : 0;
  const amplitude = playing ? 3.6 : 0;
  let path = "M0 10";
  for (let i = 2; i < x; i += 2) {
    const ease = Math.min(1, i / 14, (x - i) / 14);
    const y = 10 + Math.sin(i / 18 * Math.PI * 2) * amplitude * ease;
    path += ` L${i} ${y.toFixed(2)}`;
  }
  $("wDone").setAttribute("d", path + ` L${x} 10`);
  $("wRest").setAttribute("d", width - x > 8 ? `M${x + 8} 10H${width - 2}` : "");
  $("wDot").setAttribute("cx", x);
  $("wDot").setAttribute("cy", "10");
  $("tNow").textContent = fmt(position);
  $("wave").setAttribute("aria-valuemax", duration);
  $("wave").setAttribute("aria-valuenow", Math.floor(position));
  $("wave").setAttribute("aria-valuetext", fmt(position) + " of " + fmt(duration));
}

function playerBar() {
  syncRoom();
  if (onlineNow?.useAppleMusic && typeof appleMusicPlayback !== "undefined" && appleMusicPlayback.videoId) { renderAppleMusicPlayer(); return; }
  if (onlineNow) { renderOnlinePlayer(); return; }
  const track = tracks.get(state.currentID);
  const artwork = track ? albumFor(track) : null;
  $("nArt").innerHTML = artContents(artwork);
  $("nArt").style.setProperty("--hue", artStyle(artwork));
  $("nTitle").textContent = track?.title || "Nothing Playing";
  $("nArtist").textContent = track?.artist || "";
  $("nArtist").removeAttribute("title");
  $("localSource").textContent = "On this Mac";
  $("localSource").hidden = !track || !!state.surroundMode;
  $("localSource").title = state.sourceChannels > 2 ? "Downmix unavailable for this file’s channel layout or decoder." : "";
  $("nSrc").hidden = !track || !state.surroundMode;
  $("nSrc").textContent = state.surroundMode === "front" ? "Front L/R" : "Downmix";
  $("nSrc").setAttribute("aria-label", `Surround playback: ${$("nSrc").textContent}. Change mode.`);
  $("surroundDetails").textContent = `${state.sourceChannels} input channels · stereo output`;
  $("surroundRenderer").textContent = state.surroundRenderer || "";
  $("surroundDescription").textContent = state.surroundRenderer === "Downmix Renderer"
    ? "Render the decoded surround channels through the original engine."
    : "Mix center, surround and height into stereo. Omit the LFE channel.";
  $("surroundDialog").querySelectorAll("[data-mode]").forEach(button => {
    button.setAttribute("aria-pressed", button.dataset.mode === state.surroundMode);
  });
  if ($("surroundDialog").open && !state.surroundMode) $("surroundDialog").close();
  const favorite = track && saved.has(track.id);
  $("nLove").hidden = !track;
  $("nLove").innerHTML = favorite ? I.heartF : I.heart;
  $("nLove").setAttribute("aria-pressed", !!favorite);
  $("nLove").dataset.id = track?.id || "";
  $("pp").innerHTML = state.playing ? I.pause : I.play;
  $("pp").setAttribute("aria-label", state.playing ? "Pause" : "Play");
  $("pp").disabled = !state.tracks.length;
  $("nArt").parentElement.disabled = !track;
  document.querySelector(".prev").disabled = !track;
  document.querySelector(".next").disabled = !state.tracks.length;
  $("tEnd").textContent = fmt(track?.duration || 0);
  $("wave").tabIndex = track ? 0 : -1;
  $("wave").closest(".seek").setAttribute("aria-disabled", !track);
  $("vol").value = state.volume * 100;
  $("vol").style.setProperty("--v", $("vol").value + "%");
  drawWave();
}

function rebuildCatalogue() {
  tracks = new Map(state.tracks.map(track => [track.id, track]));
  albums = new Map();
  for (const track of tracks.values()) {
    const key = albumKey(track);
    if (!albums.has(key)) {
      const [name, artist] = JSON.parse(key);
      albums.set(key, {key, name, artist: artist || "Unknown Artist", ids: [], artwork: null});
    }
    const album = albums.get(key);
    album.ids.push(track.id);
    if (!album.artwork && track.artwork) album.artwork = track.artwork;
  }
}

window.humUI = {
  update(snapshot) {
    const refresh = state.currentID !== snapshot.currentID || state.playing !== snapshot.playing
      || state.error !== snapshot.error || !!snapshot.tracks;
    const refreshQueue = refresh || state.queue.join() !== snapshot.queue.join();
    state = {...state, ...snapshot};
    if (snapshot.tracks) rebuildCatalogue();
    if (refresh) {
      if (rememberHistory() && state.playing && state.currentID && recent[0] !== state.currentID) {
        recent = [state.currentID, ...recent.filter(id => id !== state.currentID)].slice(0, 50);
        saveLibrary();
      }
      const top = $("scroll").scrollTop;
      renderPage();
      $("scroll").scrollTop = top;
    }
    playerBar();
    if (refreshQueue) queuePanel();
  },
  tick({position, onlinePosition}) {
    state.position = position;
    if (onlinePlayback.videoId) onlinePlayback.position = onlinePosition || 0;
    drawWave();
  }
};

function playGroup(ids) {
  if (!ids.length) return;
  post("play", {id: ids[0], remaining: ids.slice(1)});
}

function openTrackMenu(element, id) {
  const pop = $("pop");
  const modalActions = [
    ["enqueue", "Play Next"],
    ["append", "Add to Queue"],
    ...playlists.map(item => ["addPlaylistTrack", "Add to " + item.name, item.id])
  ];
  const track = tracks.get(id);
  const icon = {enqueue: "next", append: "queue", addPlaylistTrack: "libAdd"};
  pop.innerHTML = (track ? `<div class="pop-head">${albumArt(albumFor(track), "cov")}<div class="ell"><b class="ell">${esc(track.title)}</b>
      <span class="ell">${esc(track.artist)}</span></div></div>` : "")
    + modalActions.map(([action, name, playlist], i) =>
    `${i === 2 ? '<div class="pop-sep"></div><div class="pop-grp">Playlists</div>' : ""}<button class="mi" data-do="${action}" data-id="${esc(id)}" data-playlist="${playlist || ""}" role="menuitem">${I[icon[action]] || ""}<span>${esc(name)}</span></button>`).join("");
  const rect = element.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(window.innerWidth - 280, rect.right - 272)) + "px";
  pop.style.top = Math.max(8, Math.min(window.innerHeight - 160, rect.bottom + 4)) + "px";
  pop.hidden = false;
  pop.querySelector("button")?.focus();
}

let notification;
function notify(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(notification);
  notification = setTimeout(() => $("toast").classList.remove("show"), 2000);
}

const actions = {
  go: ({id}) => go(id),
  back: () => go(returnView),
  import: () => post("import"),
  surround: () => $("surroundDialog").showModal(),
  surroundMode: ({mode}) => post("surroundMode", {value: mode, id: state.currentID}),
  toggle: () => onlineNow ? toggleOnlineSelection() : post("toggle"),
  prev: () => onlineNow ? stepOnline(-1) : post("previous"),
  next: () => onlineNow ? stepOnline(1) : post("next"),
  queue: () => queuePanel(!queueOpen),
  closeQ: () => { queuePanel(false); $("bQ").focus(); },
  clear: () => post("clear"),
  remove: ({index}) => post("remove", {index: +index}),
  playQueued: ({index}) => post("playQueued", {index: +index}),
  play: ({id}) => !onlineNow && id === state.currentID ? post("toggle") : post("play", {id}),
  playAlbum: ({id}) => {
    const album = albums.get(id);
    if (!onlineNow && album?.ids.includes(state.currentID)) post("toggle");
    else if (album) playGroup(album.ids);
  },
  queueAlbum: ({id}) => {
    albums.get(id)?.ids.forEach(trackID => post("enqueue", {id: trackID}));
    notify("Album added to Up Next");
  },
  nowAlbum: () => { if (onlineNow || tracks.has(state.currentID)) go("room"); },
  room: () => view === "room" ? go(returnView) : actions.nowAlbum(),
  roomAlbum: () => {
    const track = tracks.get(state.currentID);
    if (track) go("album:" + albumKey(track));
  },
  setSource: ({v}) => {
    if (v === onlineSource()) return;
    setSettings({source: v});
    const stays = ["home", "discover", "albums", "artists", "songs", "recent", "saved", "search", "settings"];
    go(stays.includes(view) || (view === "onlineLibrary" && v !== "local") ? view : "home");
  },
  save: ({id}) => {
    if (!tracks.has(id)) return;
    if (saved.has(id)) saved.delete(id);
    else saved.add(id);
    saveLibrary();
    renderPage();
    playerBar();
  },
  trackMenu: ({id}, element) => openTrackMenu(element, id),
  enqueue: ({id}) => { post("enqueue", {id, next: true}); notify("Playing next"); },
  append: ({id}) => { post("enqueue", {id}); notify("Added to Up Next"); },
  newPlaylist: () => {
    $("playlistName").value = "";
    $("playlistDialog").showModal();
  },
  playPlaylist: ({id}) => playGroup(playlists.find(p => p.id === id)?.ids.filter(id => tracks.has(id)) || []),
  addPlaylistTrack: ({id, playlist}) => {
    const item = playlists.find(p => p.id === playlist);
    if (!item || item.ids.includes(id)) return;
    item.ids.push(id);
    saveLibrary();
    renderPage();
    notify("Added to " + item.name);
  },
  removePlaylistTrack: ({id}) => {
    const item = playlists.find(p => "playlist:" + p.id === view);
    if (!item) return;
    item.ids = item.ids.filter(trackID => trackID !== id);
    saveLibrary();
    renderPage();
  }
};

document.addEventListener("click", event => {
  const element = event.target.closest("[data-do],[data-act]");
  if (!element) { $("pop").hidden = true; return; }
  const action = element.dataset.do || element.dataset.act;
  if (action !== "trackMenu" && action !== "onlineMenu") $("pop").hidden = true;
  if (Object.hasOwn(actions, action)) actions[action](element.dataset, element);
});
$("q").addEventListener("input", () => {
  if ($("q").value.trim()) go("search");
  else if (view === "search") go(returnView);
});
$("vol").addEventListener("input", event => {
  const value = +event.target.value;
  event.target.style.setProperty("--v", value + "%");
  post("volume", {value: value / 100});
});
function seekPointer(event) {
  const useAppleMusic = onlineNow?.useAppleMusic && typeof appleMusicPlayback !== "undefined" && appleMusicPlayback.videoId;
  const duration = useAppleMusic ? appleMusicPlayback.duration : (onlineNow ? onlineDuration() : tracks.get(state.currentID)?.duration);
  if (!duration) return;
  const rect = $("wave").getBoundingClientRect();
  const action = useAppleMusic ? "seekAppleMusic" : (onlineNow ? "seekOnline" : "seek");
  post(action, {value: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * duration});
}
$("wave").addEventListener("pointerdown", event => {
  $("wave").setPointerCapture(event.pointerId);
  seekPointer(event);
});
$("wave").addEventListener("pointermove", event => { if (event.buttons & 1) seekPointer(event); });
$("wave").addEventListener("keydown", event => {
  const change = {ArrowLeft: -5, ArrowRight: 5, ArrowDown: -5, ArrowUp: 5}[event.key];
  if (change) {
    event.preventDefault();
    const useAppleMusic = onlineNow?.useAppleMusic && typeof appleMusicPlayback !== "undefined" && appleMusicPlayback.videoId;
    const position = useAppleMusic ? appleMusicPlayback.position : (onlineNow ? onlinePlayback.position : state.position);
    const action = useAppleMusic ? "seekAppleMusic" : (onlineNow ? "seekOnline" : "seek");
    post(action, {value: position + change});
  }
});
document.addEventListener("keydown", event => {
  if (event.metaKey && event.key.toLowerCase() === "k") { event.preventDefault(); $("q").focus(); }
  if (event.key === "Escape") {
    if (document.querySelector("dialog[open]")) return;
    if (!$("pop").hidden) $("pop").hidden = true;
    else if (queueOpen) actions.closeQ();
  }
  if (event.code === "Space" && !event.target.closest("button,input,[role=slider]")) {
    event.preventDefault();
    actions.toggle();
  }
  const queued = event.target.closest(".qs [draggable]");
  if (queued && event.altKey && ["ArrowUp", "ArrowDown"].includes(event.key)) {
    event.preventDefault();
    const from = +queued.dataset.index;
    const to = from + (event.key === "ArrowUp" ? -1 : 1);
    if (to < 0 || to >= state.queue.length) return;
    if (state.queue[from] !== state.queue[to]) queueFocusIndex = to;
    post("move", {from, to});
  }
});
$("qs").addEventListener("dragstart", event => {
  const row = event.target.closest("[draggable]");
  if (!row) return;
  draggedIndex = +row.dataset.index;
  event.dataTransfer.setData("text/plain", "hum-queue");
  event.dataTransfer.effectAllowed = "move";
});
$("qs").addEventListener("dragover", event => {
  const row = event.target.closest("[draggable]");
  if (draggedIndex === null || !row) return;
  event.preventDefault();
  document.querySelector(".qs .over")?.classList.remove("over");
  row.classList.add("over");
});
$("qs").addEventListener("drop", event => {
  const row = event.target.closest("[draggable]");
  if (draggedIndex === null || !row) return;
  event.preventDefault();
  post("move", {from: draggedIndex, to: +row.dataset.index});
});
$("qs").addEventListener("dragend", () => {
  draggedIndex = null;
  document.querySelector(".qs .over")?.classList.remove("over");
});

const art = document.createElement("span");
art.id = "nArt";
art.className = "cov album-art";
$("nArt").replaceWith(art);
const source = document.createElement("span");
source.id = "localSource";
source.className = "srcbtn local-source";
source.textContent = "On this Mac";
$("nSrc").before(source);
$("nSrc").dataset.act = "surround";
$("nSrc").setAttribute("aria-haspopup", "dialog");
$("nSrc").removeAttribute("aria-expanded");
$("nLove").dataset.do = "save";
$("win").insertAdjacentHTML("beforeend", `<dialog id="playlistDialog" aria-label="New Playlist">
  <form id="playlistForm"><label>Playlist name<input id="playlistName" required maxlength="120"></label>
    <div class="btns"><button class="btn" id="cancelPlaylist" type="button">Cancel</button>
    <button class="btn hot">Create</button></div></form></dialog>
  <dialog id="surroundDialog" aria-labelledby="surroundTitle">
    <h2 id="surroundTitle">Surround playback</h2>
    <p id="surroundDetails"></p>
    <div class="surround-options" role="group" aria-label="Listening mode">
      <button class="btn" data-do="surroundMode" data-mode="downmix" aria-pressed="false">
        <b id="surroundRenderer"></b><span id="surroundDescription"></span>
      </button>
      <button class="btn" data-do="surroundMode" data-mode="front" aria-pressed="false">
        <b>Front L/R</b><span>Play only the front left and right channels at the same gain.</span>
      </button>
    </div>
    <form class="btns" method="dialog"><button class="btn">Done</button></form>
  </dialog>`);
$("cancelPlaylist").onclick = () => $("playlistDialog").close();
$("playlistForm").onsubmit = event => {
  event.preventDefault();
  const name = $("playlistName").value.trim();
  if (!name) return;
  const id = crypto.randomUUID();
  playlists.push({id, name, ids: []});
  saveLibrary();
  $("playlistDialog").close();
  go("playlist:" + id);
};
document.querySelectorAll("[data-ico]").forEach(element => { element.innerHTML = I[element.dataset.ico]; });
document.querySelector(".prev").innerHTML = I.prev;
document.querySelector(".next").innerHTML = I.next;
$("bQ").innerHTML = I.queue;
$("bLyr").innerHTML = I.lyrics;
$("bLyr").dataset.act = "room";
$("bLyr").setAttribute("aria-label", "Listening Room");
$("bLyr").title = "Listening Room";
new ResizeObserver(drawWave).observe($("wave"));

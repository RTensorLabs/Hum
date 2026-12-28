import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

// Runs the Mac app's page scripts against a stand-in DOM: enough for the queue, the feeds and the lists, no layout.
// With HUM_PAGE=phone it runs the iPhone app's page instead, which is the same scripts and iOS/Web/Phone.js.
const phone = process.env.HUM_PAGE === 'phone';
const read = path => fs.readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const design = read('design/hum-mac-discover.html');
const chrome = design.slice(design.indexOf('const P='), design.indexOf('/* ---------- demo catalogue'));
const titleWords = 'const songTitleWords = ' + read('../app/src/main/resources/song-title-words.json') + ';'; // As build.sh writes it.
const scripts = [...(phone ? [read('../iOS/Web/Device.js')] : []), chrome, read('Sources/Icons.js'), read('Sources/Hum.js'), titleWords, read('Sources/SongMatching.js'), read('Sources/Providers.js'),
  ...(phone ? [read('../iOS/Web/Phone.js')] : []), read('Sources/Start.js')];
const wait = (ms = 5) => new Promise(resolve => setTimeout(resolve, ms));

function element(id = '') {
  const classes = new Set(), listeners = new Map();
  const self = {id, dataset: {}, innerHTML: '', textContent: '', value: '', hidden: false, scrollTop: 0, clientWidth: 900,
    style: {setProperty() {}}, listeners,
    classList: {add: (...names) => names.forEach(name => classes.add(name)), remove: (...names) => names.forEach(name => classes.delete(name)),
      contains: name => classes.has(name),
      toggle(name, on = !classes.has(name)) { if (on) classes.add(name); else classes.delete(name); return on; }},
    addEventListener: (type, handler) => listeners.set(type, handler),
    setAttribute() {}, removeAttribute() {}, getAttribute: () => null, insertAdjacentHTML() {}, before() {}, append() {}, remove() {},
    replaceWith() {}, focus() {}, animate() {}, getAnimations: () => [], getBoundingClientRect: () => ({left: 0, top: 0, width: 0, height: 0}),
    querySelector: selector => /^\.(body|seg)$/.test(selector) || phone && /^(h2|\.empty)$/.test(selector) ? element() : null, querySelectorAll: () => [], children: []};
  self.closest = () => self;
  self.parentElement = {};
  return self;
}

/** Loads the page. `answer(request)` plays the native side: return a result, or throw to fail the request. */
function page(answer = () => ({}), preferences = {}) {
  const elements = new Map(), named = new Map(), events = new Map(), posts = [];
  const get = (map, key) => { if (!map.has(key)) map.set(key, element(key)); return map.get(key); };
  let context;
  const reply = async message => {
    let result;
    try { result = {result: await answer(message)}; } catch (error) { result = {error: {message: error.message}}; }
    context.humUI.providerReply({id: message.id, result: result.error ? result : result.result});
  };
  const document = {getElementById: id => get(elements, id), documentElement: element(), head: element(),
    querySelector: selector => /^\.(prev|next|prov)$/.test(selector) ? get(named, selector) : null,
    querySelectorAll: () => [], createElement: () => element(), addEventListener: (type, handler) => events.set(type, handler)};
  class Observer { observe() {} unobserve() {} disconnect() {} }
  const storage = new Map([['hum-library', JSON.stringify(preferences)]]);
  context = {document, console, URL, setTimeout, clearTimeout, setInterval, clearInterval, performance, crypto: globalThis.crypto,
    ResizeObserver: Observer, MutationObserver: Observer, HTMLImageElement: class {}, innerWidth: 1160, innerHeight: 780,
    localStorage: {getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value)},
    matchMedia: () => ({matches: false, addEventListener() {}}), getComputedStyle: () => ({gridTemplateColumns: '220px 900px 0px'}),
    addEventListener() {}, requestAnimationFrame: run => setTimeout(run, 0),
    webkit: {messageHandlers: {hum: {postMessage(message) {
      posts.push(message);
      if (['provider', 'verifyProvider', 'disconnectProvider'].includes(message.action)) reply(message);
    }}}}};
  context.window = context;
  vm.createContext(context);
  for (const script of scripts) vm.runInContext(script, context);
  const run = code => vm.runInContext(code, context);
  return {run, posts, $: id => get(elements, id), named: selector => get(named, selector), played: () => posts.filter(post => /^play/.test(post.action)).map(post => post.action + ':' + post.id)};
}

const video = n => 'AAAAAAAAAA' + n;
const song = n => ({id: 'yt:' + video(n), title: 'Song ' + n, artist: 'Artist ' + n, kind: 'song'});
const cover = 'https://i.scdn.co/image/ab67616d0000b273';
const track = n => ({id: 'T'.repeat(21) + n, title: 'Track ' + n, artist: 'Band', kind: 'track', durationMs: 200000, artwork: cover + n});
/** A list on screen whose rows are the given items; returns the row to click. */
function rows(app, provider, items) {
  app.run('onlineItems.clear()');
  app.run(`(${JSON.stringify(items)}).forEach(item => onlineEntry(${JSON.stringify(provider)}, item))`);
  const list = {querySelectorAll: () => all};
  const all = items.map(item => {
    const main = {dataset: {id: provider + ':' + item.id}}, row = {querySelector: () => main};
    main.closest = selector => selector === '.provider-list' ? list : row;
    return main;
  });
  return index => { app.run('globalThis').clicked = all[index]; app.run('openOnlineItem(clicked.dataset.id, clicked)'); };
}

function spotifyWithLocalCopy() {
  const app = page(({method, args}) => {
    if (method !== 'search-songs') return {};
    const n = args.query.match(/Track (\d)/)[1];
    return {tracks: [{...track(n), id: 'yt:' + video(n)}]};
  }, {settings: {source: 'spotify', autoplay: false}});
  app.run(`humUI.update({tracks: [{id: "local-2", title: "Track 2", artist: "Band", album: "X", duration: 201}], queue: [], currentID: null,
    playing: false, error: null, position: 0, volume: 1})`);
  return app;
}

test('a song that is also on this Mac keeps the online queue and its cover', async () => {
  const app = spotifyWithLocalCopy();
  rows(app, 'spotify', [1, 2, 3].map(track))(0);
  await wait();
  app.run('actions.next()');
  await wait();
  assert.equal(app.played().at(-1), 'playMatch:local-2');
  assert.deepEqual(app.run('onlineQueue.map(item => item.title).join()'), 'Track 1,Track 2,Track 3');
  app.run('humUI.update({...state, currentID: "local-2", playing: true, position: 1})');
  assert.match(app.run('artImg(onlineNow.item.artwork, 544)'), /ab67616d0000b2732/);
  assert.match(app.run('roomTrack().art'), /ab67616d0000b2732/);
  assert.equal(app.run('$("localSource").textContent'), phone ? 'On this iPhone' : 'On this Mac');
  assert.equal(app.run('playbackTimeline().seekAction + playbackTimeline().duration + playbackTimeline().playing'), 'seek201true');
  app.run('actions.toggle()');
  assert.equal(app.posts.filter(post => post.action === 'toggle').length, 1);
  app.run('humUI.localEnded({id: "local-2"})');
  await wait();
  assert.equal(app.run('onlineNow.item.title'), 'Track 3');
  assert.equal(app.played().at(-1), 'playOnline:' + video(3));
});

test('a local file that cannot be opened shows its error, and Play tries again', async () => {
  const app = spotifyWithLocalCopy();
  rows(app, 'spotify', [2, 3].map(track))(0);
  await wait();
  app.run('humUI.update({...state, error: "Audio file is missing."})');
  assert.equal(app.run('$("nArtist").textContent'), 'Audio file is missing.');
  app.run('actions.toggle()');
  await wait();
  assert.deepEqual(app.played(), ['playMatch:local-2', 'playMatch:local-2']);
});

test('songs from a Spotify playlist keep their cover in the player, the queue and the room', async () => {
  const app = spotifyWithLocalCopy();
  rows(app, 'spotify', [1, 3, 4].map(track))(1);
  await wait();
  if (phone) app.run('openPlayer()'); // The iPhone draws the queue inside its player.
  app.run('queueOpen = true; queuePanel()');
  assert.match(app.$('nArt').innerHTML || app.run('$("nArt").innerHTML'), /ab67616d0000b2733/);
  assert.match(app.$('qs').innerHTML, /ab67616d0000b2733[^]*ab67616d0000b2734/);
  assert.match(app.run('roomTrack().art'), /ab67616d0000b2733/);
});

test('a playlist that repeats a song starts from the row that was clicked', async () => {
  const app = page(() => ({}), {settings: {source: 'youtube', autoplay: false}});
  rows(app, 'youtube', [1, 2, 3, 1, 4].map(song))(3);
  assert.equal(app.run('onlineIndex'), 3);
  assert.equal(app.run('onlineQueue[onlineIndex + 1].title'), 'Song 4');
});

test('radio that arrives late does not replace a song chosen meanwhile', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const app = page(async ({method}) => { if (method !== 'radio') return {}; await gate; return {tracks: [7, 8].map(song)}; },
    {settings: {source: 'youtube'}});
  rows(app, 'youtube', [1, 2].map(song))(1);
  await wait();
  app.run(`humUI.onlineEnded({videoId: "${video(2)}"})`);
  app.run('actions.prev()');
  assert.equal(app.run('onlineNow.item.title'), 'Song 1');
  release();
  await wait();
  assert.equal(app.run('onlineNow.item.title'), 'Song 1');
  assert.equal(app.run('onlineQueue.length'), 4);
});

test('the Listening Room keeps its song available to the menu, and opening a list from it closes its queue', async () => {
  const app = page(() => ({}), {settings: {source: 'youtube', autoplay: false}});
  rows(app, 'youtube', [1, 2].map(song))(0);
  await wait();
  app.run('roomQueueOpen = true; go("room")');
  assert.equal(app.run('onlineItems.has(onlineNow.key)'), true);
  assert.equal(app.$('win').classList.contains('q-open'), true);
  app.run('openCollection({id: "PL1", title: "List", kind: "playlist", provider: "youtube"})');
  assert.equal(app.$('win').classList.contains('q-open'), false);
});

test('a background refresh that fails keeps the page usable and says so', async () => {
  let fail = false;
  const app = page(({method}) => {
    if (method !== 'home') return {};
    if (fail) throw new Error('offline');
    return {sections: [{title: 'Quick', items: [1, 2, 3].map(song)}], hasMore: true};
  }, {settings: {source: 'youtube', autoplay: false}});
  await wait();
  fail = true;
  app.run('actions.refreshFeed({id: "home"})');
  assert.match(app.$('page').innerHTML, /Loading…/);
  await wait();
  assert.doesNotMatch(app.$('page').innerHTML, /Loading…/);
  assert.match(app.$('page').innerHTML, /Song 1[^]*Load More/);
  assert.equal(app.$('toast').textContent, 'offline');
});

test('a shelf Spotify could not load is not reported as empty', async () => {
  const app = page(({method}) => method === 'library' ? {sections: [], unavailable: ['Liked songs']} : {}, {settings: {source: 'spotify'}});
  app.run('go("songs")');
  await wait();
  assert.match(app.$('page').innerHTML, /couldn't load: Liked songs/);
  assert.doesNotMatch(app.$('page').innerHTML, /will appear here/);
  app.run('go("albums")');
  assert.match(app.$('page').innerHTML, /Albums you save will appear here/);
});

test('the sidebar lists every playlist, 50 at a time and never without end', async () => {
  let pages = total => ({offset = 0}) => ({nextOffset: offset + 50 < total ? offset + 50 : -1,
    items: Array.from({length: Math.min(50, total - offset)}, (_, i) => ({id: 'p' + (offset + i), title: 'List ' + (offset + i)}))});
  let list = pages(130);
  const app = page(({method, args}) => method === 'playlists' ? list(args) : {name: 'Me'}, {settings: {source: 'spotify'}});
  if (phone) app.run('go("playlists")');
  await wait(20);
  assert.equal(app.run('accountPlaylists.get("spotify").items.length'), 130);
  list = pages(Infinity);
  app.run('accountPlaylists.clear(); ' + (phone ? 'renderPage()' : 'sidebar()'));
  await wait(20);
  assert.equal(app.run('accountPlaylists.get("spotify").items.length'), 1000);
  assert.match(app.$(phone ? 'page' : 'navs').innerHTML, /List 999</);
});

test('the newest Spotify playlist leads the sidebar whichever page it came on; YouTube keeps its order', async () => {
  const spotify = [{items: [{id: 'a', title: 'Pinned', addedAt: 1}, {id: 'b', title: 'Older', addedAt: 5}], nextOffset: 50},
    {items: [{id: 'c', title: 'Made today', addedAt: 9}], nextOffset: -1}];
  const answers = {spotify: args => spotify[args.offset ? 1 : 0], youtube: () => ({playlists: [{id: 'y1', title: 'First'}, {id: 'y2', title: 'Second'}]})};
  for (const [source, order] of [['spotify', 'cba'], ['youtube', 'y1y2']]) {
    const app = page(({method, args}) => method === 'playlists' ? answers[source](args) : {name: 'Me'}, {settings: {source}});
    if (phone) app.run('go("playlists")');
    await wait(20);
    assert.equal(app.run(`accountPlaylists.get("${source}").items.map(item => item.id).join("")`), order);
  }
});

test('the sidebar says why there are no playlists', async () => {
  let answer = () => { throw new Error('Connect Spotify in Settings to continue.'); };
  let name;
  const app = page(({method}) => method === 'playlists' ? answer() : {name}, {settings: {source: 'spotify'}});
  if (phone) app.run('go("playlists")');
  await wait();
  if (phone) assert.match(app.$('page').innerHTML, /Connect Spotify in Settings to continue\.[^]*data-do="openAccounts"/);
  else assert.match(app.$('navs').innerHTML, /Sign in to see playlists/);
  name = 'Me';
  answer = () => { throw new Error('Spotify <broke>.'); };
  await app.run('accountAction("spotify", "verifyProvider")');
  await wait();
  if (phone) app.run('go("playlists")');
  assert.match(app.$(phone ? 'page' : 'navs').innerHTML, phone ? /Spotify &lt;broke&gt;\.[^]*data-do="reloadPlaylists"/ : /Spotify &lt;broke&gt;\.[^]*data-do="reloadPlaylists">Retry/);
  answer = () => ({items: []});
  app.run('actions.reloadPlaylists()');
  await wait();
  assert.match(app.$(phone ? 'page' : 'navs').innerHTML, phone ? /Your playlists will appear here/ : /No playlists yet/);
});

test('covers come from Spotify and YouTube image servers only', () => {
  const app = page();
  const kept = url => app.run(`providerArtwork(${JSON.stringify(url)})`) !== '';
  for (const host of ['i.scdn.co', 'mosaic.scdn.co', 'charts-images.scdn.co', 'pickasso.spotifycdn.com', 'image-cdn-ak.spotifycdn.com', 'i.ytimg.com'])
    assert.equal(kept(`https://${host}/image/a`), true, host);
  for (const url of ['http://i.scdn.co/a', 'https://scdn.co.evil.com/a', 'https://evilscdn.co/a', 'https://evilspotifycdn.com/a',
    'https://user@i.scdn.co/a', 'https://evil.com/i.scdn.co', 'javascript:alert(1)']) assert.equal(kept(url), false, url);
});

test('launch checks accounts, not this Mac', async () => {
  const app = page(() => ({}), {settings: {source: 'local'}, linked: ['spotify']});
  await wait();
  assert.deepEqual(app.posts.filter(post => post.action === 'verifyProvider').map(post => post.provider), ['spotify']);
});

test('every colour the styles use is defined', () => {
  const styles = read('Sources/Tokens.css') + read('Sources/Theme.css') + read('Sources/Hum.css');
  const defined = new Set([...(styles + design + scripts.join('') + [...read('Sources/Providers.js').matchAll(/paletteTokens = \[(.*?)\]/g)][0][1]
    .replace(/"([\w-]+)"/g, '--$1:')).matchAll(/(--[\w-]+)["']?\s*[:,]/g)].map(match => match[1]));
  const used = new Set([...read('Sources/Hum.css').matchAll(/var\((--[\w-]+)\)/g)].map(match => match[1]));
  assert.deepEqual([...used].filter(name => !defined.has(name)), []);
});

test('songs match in every way the two services name them, as on Android', () => {
  const app = page();
  app.run('globalThis').cases = JSON.parse(read('../app/src/test/resources/recording-match.json'));
  const wrong = app.run(`cases.map(([title, artist, durationMs, t, a, d, wanted]) => {
    const song = {title, artist, durationMs}, other = {title: t, artist: a, durationMs: d};
    const match = matching.closest(song, [other]), found = !match ? "no" : match.exact ? "exact" : match.sure ? "close" : "doubtful";
    return found === wanted ? "" : found + " instead of " + wanted + ": " + title + " / " + t;
  }).filter(Boolean).join("\\n")`);
  assert.equal(wrong, '');
});

const recording = n => ({id: 'yt:' + video(n), title: 'Track ' + n, artist: 'Band', durationMs: 200000});

test('the queue passes over a Spotify song YouTube does not have, but a picked one keeps its error', async () => {
  const app = page(({method, args}) => {
    if (method !== 'search-songs') return {};
    const n = args.query.match(/Track (\d)/)[1];
    return {tracks: n === '2' ? [] : [recording(n)]};
  });
  const click = rows(app, 'spotify', [track(1), track(2), track(3)]);
  click(0);
  await wait();
  assert.equal(app.run('onlineNow.videoId'), video(1));
  app.run(`humUI.onlineEnded({videoId: ${JSON.stringify(video(1))}})`);
  await wait(20);
  assert.equal(app.run('onlineIndex'), 2);
  assert.equal(app.run('onlineNow.videoId'), video(3));
  click(1);
  await wait(20);
  assert.equal(app.run('onlineIndex'), 1);
  assert.match(app.run('onlinePlayback.error'), /No matching recording/);
});

test('a song YouTube refuses is passed over, a lost connection is not', async () => {
  const app = page();
  rows(app, 'youtube', [song(1), song(2), song(3)])(0);
  await wait();
  app.run('stepOnline(1)');
  await wait();
  app.run(`humUI.onlinePlayback({videoId: ${JSON.stringify(video(2))}, playing: false, error: "Private video", problem: "PLAYER_REJECTED"})`);
  await wait();
  assert.equal(app.run('onlineIndex'), 2);
  app.run('stepOnline(-1)');
  app.run('stepOnline(1)');
  await wait();
  app.run(`onlineQueue.push(onlineQueue[0]); humUI.onlinePlayback({videoId: ${JSON.stringify(video(3))}, playing: false, error: "Offline", problem: "NETWORK"})`);
  assert.equal(app.run('onlineIndex'), 2);
});

test('a Spotify song goes on with Spotify radio, and with YouTube radio when Spotify has none', async () => {
  let mix = [track(1), track(7), track(8)];
  const app = page(({provider, method, args}) => {
    if (method === 'search-songs') return {tracks: [recording(args.query.match(/Track (\d)/)[1])]};
    if (method === 'radio') return provider === 'spotify' ? {items: mix} : {tracks: [song(5)]};
    return {};
  }, {settings: {source: 'spotify'}});
  rows(app, 'spotify', [track(1)])(0);
  await wait(20);
  assert.equal(app.run('onlineQueue.map(item => item.title).join()'), 'Track 1,Track 7,Track 8');
  mix = [];
  rows(app, 'spotify', [track(2)])(0);
  await wait(20);
  assert.equal(app.run('onlineQueue.map(item => item.title).join()'), 'Track 2,Song 5');
});

test('radio that failed once is asked again when the last song ends', async () => {
  let online = false;
  const app = page(({method}) => {
    if (method !== 'radio') return {};
    if (!online) throw new Error('offline');
    return {tracks: [song(6)]};
  });
  rows(app, 'youtube', [song(1)])(0);
  await wait();
  online = true;
  app.run(`humUI.onlineEnded({videoId: ${JSON.stringify(video(1))}})`);
  await wait(20);
  assert.equal(app.run('onlineNow.videoId'), video(6));
});

test('Spotify search asks for new songs and lists playlists', async () => {
  const app = page(({provider, method}) => method === 'search' && provider === 'spotify'
    ? {items: [track(1)], playlists: [{id: 'P'.repeat(22), kind: 'playlist', title: 'This Is Band', artist: '', artwork: ''}]} : {}, {settings: {source: 'spotify'}});
  app.$('q').value = 'band';
  app.run('view = "search"; searchOnline()');
  await wait();
  assert.equal(app.posts.find(post => post.method === 'search').args.recent, true);
  assert.match(app.run('onlineSearchResults("band")'), /Track 1[\s\S]*Playlists[\s\S]*This Is Band/);
});

test('every song, of every genre, matches however YouTube labels it, and never another version', () => {
  const app = page();
  app.run('globalThis').songs = JSON.parse(read('../app/src/test/resources/spotify-songs.json'));
  const wrong = app.run(`songs.flatMap(([title, artist, durationMs]) => {
    const song = {id: "s", title, artist, durationMs}, names = artist.split(", ");
    const plain = title.replace(/\\s*[([].*$|\\s+-\\s.*$/, "");
    const guest = /\\b(feat|with)\\b/i.test(title), labelled = plain !== title;
    const found = (t, a = artist, ms = durationMs) => !!matching.best(song, [{title: t, artist: a, durationMs: ms}]);
    const yes = {itself: found(title), rounded: found(title, artist, Math.ceil(durationMs / 1000) * 1000), capitals: found(title.toUpperCase()),
      "official audio": found(title + " (Official Audio)"), video: found(names[0] + " - " + title + " (Official Music Video)", names[0]),
      "first artist": found(title, names[0]), "&": found(title, names.join(" & ")), topic: found(title, names[0] + " - Topic"),
      remaster: found(title + " (Remastered)"), explicit: found(title + " (Explicit)"), "album version": found(title + " (Album Version)"),
      "a film": /from/i.test(title) || found(title + ' (From "Some Film")'), "any subtitle": found(title + " (Some Subtitle)")};
    const no = {live: found(title + " (Live)"), remix: !/remix/i.test(title) && found(title + " (Remix)"), acoustic: found(title + " (Acoustic)"), karaoke: found(title + " (Karaoke)"),
      slowed: found(title + " (Slowed + Reverb)"), language: found(title + " (Spanish Version)"), part: found(title + " (Part 2)"),
      "another artist": found(title, "Somebody Else"), tribute: found(title, names[0] + " Tribute Band"), "another length": found(title, artist, durationMs * 1.3),
      "another song": found("Something Different"), "another guest": found(title + " (feat. Somebody Else)")};
    return [...Object.entries(yes).filter(([, hit]) => !hit).map(([name]) => "missed " + name + ": " + title + " / " + artist),
      ...Object.entries(no).filter(([, hit]) => hit).map(([name]) => "wrongly took " + name + ": " + title + " / " + artist)];
  }).join("\\n")`);
  assert.equal(wrong, '');
});

const snapshot = (id, state) => `humUI.onlinePlayback({videoId: ${JSON.stringify(id)}, playing: false, ...${JSON.stringify(state)}})`;

test('a doubtful recording plays only when no search finds a better one', async () => {
  const cut = {id: 'yt:' + video(1), title: 'Track 1', artist: 'Band', durationMs: 215000};
  let others = [recording(2)];
  others[0].title = 'Track 1';
  const app = page(({method}) => method === 'search-songs' ? {tracks: [cut]} : method === 'search-videos' ? {tracks: others} : {});
  rows(app, 'spotify', [track(1)])(0);
  await wait(20);
  assert.equal(app.run('onlineNow.videoId'), video(2));
  others = [];
  const alone = page(({method}) => method === 'search-songs' ? {tracks: [cut]} : method === 'search-videos' ? {tracks: others} : {});
  rows(alone, 'spotify', [track(1)])(0);
  await wait(20);
  assert.equal(alone.run('onlineNow.videoId'), video(1));
});

test('another recording is tried when YouTube refuses the one found', async () => {
  const app = page(({method}) => method === 'search-songs'
    ? {tracks: [1, 2, 3, 4].map(n => ({...recording(1), id: 'yt:' + video(n)}))} : {});
  rows(app, 'spotify', [track(1)])(0);
  await wait(20);
  for (const n of [1, 2]) {
    assert.equal(app.run('onlineNow.videoId'), video(n));
    app.run(snapshot(video(n), {error: 'Private video', problem: 'PLAYER_REJECTED'}));
    await wait(20);
  }
  assert.equal(app.run('onlineNow.videoId'), video(3));
  app.run(snapshot(video(3), {error: 'Private video', problem: 'PLAYER_REJECTED'}));
  await wait(20);
  assert.equal(app.run('onlineNow.videoId'), video(3), 'three refusals are enough');
  assert.equal(app.run('onlinePlayback.error'), 'Private video');
});

test('the song looked up ahead is searched once, and one YouTube lacks is not searched again at once', async () => {
  const app = page(({method}) => method.startsWith('search') ? {tracks: []} : {});
  await app.run(`Promise.allSettled([findRecording(${JSON.stringify(track(1))}), findRecording(${JSON.stringify(track(1))})])`);
  const searches = app.posts.filter(post => post.method?.startsWith('search')).length;
  assert.equal(searches, 2); // The song search and the video search.
  await app.run(`findRecording(${JSON.stringify(track(1))}).catch(() => {})`);
  assert.equal(app.posts.filter(post => post.method?.startsWith('search')).length, searches);
});

const appleMusic = () => {
  const app = page(({method}) => method === 'search-songs' ? {tracks: [recording(1)]} : {}, {settings: {source: 'spotify', audioSource: 'appleMusic', autoplay: false}});
  app.run('humUI.appleMusicStatus({authorized: true, subscribed: true})');
  return app;
};

test('a song Apple Music cannot play is played from YouTube Music', async () => {
  const app = appleMusic();
  rows(app, 'youtube', [song(1), song(2)])(0);
  await wait();
  assert.equal(app.played().at(-1), 'playAppleMusic:' + video(1));
  app.run(`humUI.appleMusicPlayback({videoId: ${JSON.stringify(video(9))}, error: "Too late"})`);
  assert.equal(app.played().at(-1), 'playAppleMusic:' + video(1), 'news of an earlier song changes nothing');
  app.run(`humUI.appleMusicPlayback({videoId: ${JSON.stringify(video(1))}, error: "Song not found on Apple Music."})`);
  assert.equal(app.played().at(-1), 'playOnline:' + video(1));
  assert.equal(app.run('playbackTimeline().seekAction'), 'seekOnline');
});

test('the last Apple Music song ends quietly and Play starts it again', async () => {
  const app = appleMusic();
  rows(app, 'youtube', [song(1)])(0);
  await wait();
  app.run(`humUI.appleMusicPlayback({videoId: ${JSON.stringify(video(1))}, playing: true, loading: false, duration: 200})`);
  app.run(`humUI.appleMusicEnded({videoId: ${JSON.stringify(video(1))}})`);
  await wait();
  assert.doesNotMatch(app.run('$("nArtist").textContent'), /Loading/);
  app.run('actions.toggle()');
  await wait();
  assert.deepEqual(app.played(), ['playAppleMusic:' + video(1), 'playAppleMusic:' + video(1)]);
});

test('Apple Music picks its recording by the same rules, or none', () => {
  const app = page();
  const pick = candidates => app.run(`humUI.pickRecording(${JSON.stringify({title: 'Track 1', artist: 'Band', durationMs: 200000})}, ${JSON.stringify(candidates)})`);
  assert.equal(pick([{title: 'Track 1 (Live)', artist: 'Band', durationMs: 200000}, {title: 'Track 1', artist: 'Band', durationMs: 201000}]), 1);
  assert.equal(pick([{title: 'Something Else', artist: 'Band', durationMs: 200000}]), -1);
});

test('radio still being found for an old queue does not keep the new one from getting its own', async () => {
  let answer;
  const app = page(({method, args}) => method !== 'radio' ? {}
    : args.videoId === video(1) ? new Promise(resolve => { answer = () => resolve({tracks: [song(7)]}); }) : {tracks: [song(8)]});
  rows(app, 'youtube', [song(1)])(0);
  await wait();
  rows(app, 'youtube', [song(2)])(0);
  await wait(20);
  assert.equal(app.run('onlineQueue.map(item => item.title).join()'), 'Song 2,Song 8');
  answer();
  await wait(20);
  assert.equal(app.run('onlineQueue.map(item => item.title).join()'), 'Song 2,Song 8');
});

test('autoplay goes on after hundreds of songs', async () => {
  const app = page(({method}) => method === 'radio' ? {tracks: [song(9)]} : {});
  rows(app, 'youtube', [song(1)])(0);
  await wait(20);
  app.run('onlineQueue.length = 1; onlineQueue.unshift(...Array(300).fill(onlineQueue[0])); onlineIndex = 300; autoplay.tried.clear(); extendWithRadio(true)');
  await wait(20);
  assert.equal(app.run('onlineQueue.length'), 302);
});

test('the limit on skipped songs starts over when a song on this Mac plays', async () => {
  const app = spotifyWithLocalCopy();
  rows(app, 'spotify', [2, 3].map(track))(0);
  await wait();
  app.run('passing.count = 4; humUI.update({...state, currentID: "local-2", playing: true})');
  assert.equal(app.run('passing.count'), 0);
});

test('nothing made from one YouTube account stays after Disconnect or Clear History', async () => {
  const app = page(() => ({}), {settings: {source: 'youtube'}});
  await wait();
  const fill = 'personalRows.set("home", {sections: [], at: Date.now()}); historySeeds = Promise.resolve([])';
  app.run(fill + '; setSettings({source: "local"})');
  await app.run('accountAction("youtube", "disconnectProvider")');
  assert.equal(app.run('personalRows.size + String(historySeeds)'), '0null');
  app.run(fill + '; actions.clearHistory()');
  assert.equal(app.run('personalRows.size + String(historySeeds)'), '0null');
  assert.equal(app.posts.filter(post => post.action === 'clearAudioCache').length, 1);
});

test('Retry asks for the playlist page that did not arrive', async () => {
  let fail = false;
  const app = page(({method, args}) => {
    if (method !== 'playlist-tracks') return {};
    if (fail) throw new Error('offline');
    return {tracks: [song(1 + args.page)], hasMore: true};
  });
  app.run(`openCollection(${JSON.stringify({id: 'PLmine', provider: 'youtube', kind: 'playlist', title: 'Mine'})})`);
  await wait();
  const more = () => app.run('loadCollection(collection, true)');
  fail = true; await more(); fail = false; await more(); await more();
  assert.deepEqual(app.posts.filter(post => post.method === 'playlist-tracks').map(post => post.args.page), [0, 1, 1, 2]);
  assert.equal(app.run('collection.result.items.map(item => item.title).join()'), 'Song 1,Song 2,Song 3');
});

test('covers of songs on this Mac are addresses, never whole pictures in the page', () => {
  const app = page();
  const cover = artwork => app.run(`artContents({artwork: ${JSON.stringify(artwork)}})`);
  assert.match(cover('hum-cover://art/' + 'a'.repeat(64)), /<img src="hum-cover:/);
  for (const other of ['data:image/jpeg;base64,AAAA', 'hum-cover://art/../library.json', 'https://evil.com/a.jpg']) assert.doesNotMatch(cover(other), /<img/);
});

test('a list of thousands of songs puts only the rows near the window in the page', () => {
  const app = page();
  const load = count => app.run(`humUI.update({...state, tracks: Array.from({length: ${count}}, (_, n) => ({id: 't' + n, title: 'Song ' + n, artist: 'Band', album: 'Album', duration: 200}))})`);
  load(50);
  assert.equal(app.run('list([...tracks.keys()])').split('class="row').length - 1, 50);
  load(5000);
  const html = app.run('list([...tracks.keys()])');
  assert.doesNotMatch(html, /class="row/);
  const row = app.run('longLists.rowHeight');
  assert.match(html, new RegExp(`height:${5000 * row}px`));
  app.run(`globalThis.long = {dataset: {list: String(longLists.onPage.length - 1)}, style: {}, getBoundingClientRect: () => ({top: -${row} * 3000})};
    $("page").querySelectorAll = () => [long]; $("scroll").getBoundingClientRect = () => ({top: 0, height: ${row * 10}}); drawLongLists()`);
  const drawn = [...app.run('long.innerHTML').matchAll(/<span class="n">(\d+)</g)].map(match => +match[1]);
  assert(drawn.length < 100 && drawn[0] <= 2981 && drawn.at(-1) >= 3031, drawn[0] + '-' + drawn.at(-1));
  assert.equal(app.run('long.style.paddingTop'), (drawn[0] - 1) * row + 'px');
});

test('a song that asks for a sign-in keeps its recording, and plays once somebody is signed in', async () => {
  const app = page(({method, action}) => action === 'verifyProvider' ? {name: 'Me'} : method === 'search-songs' ? {tracks: [recording(1)]} : {});
  rows(app, 'spotify', [track(1)])(0);
  await wait(20);
  app.run(snapshot(video(1), {error: 'Sign in to confirm your age', problem: 'AUTH_REQUIRED'}));
  await wait(20);
  assert.equal(app.run('onlinePlayback.error'), 'Sign in to confirm your age');
  app.run(snapshot(video(1), {error: 'Private video', problem: 'PLAYER_REJECTED'}));
  await wait(20);
  assert.match(app.run('onlinePlayback.error'), /would not play it here/);
  await app.run('accountAction("youtube", "verifyProvider")');
  app.run('actions.toggle()');
  await wait(20);
  assert.equal(app.played().at(-1), 'playOnline:' + video(1));
});

test('a doubtful recording found while a search failed is not kept', async () => {
  let offline = true;
  const cut = {id: 'yt:' + video(1), title: 'Track 1', artist: 'Band', durationMs: 215000};
  const app = page(({method}) => {
    if (method === 'search-songs') return {tracks: [cut]};
    if (method === 'search-videos') { if (offline) throw new Error('offline'); return {tracks: [{...recording(2), title: 'Track 1'}]}; }
    return {};
  });
  const click = rows(app, 'spotify', [track(1)]);
  click(0);
  await wait(20);
  assert.equal(app.run('onlineNow.videoId'), video(1));
  offline = false;
  app.run('onlineNow = null');
  click(0);
  await wait(20);
  assert.equal(app.run('onlineNow.videoId'), video(2));
});

test('a song on this Mac plays only when it surely is the one', () => {
  const app = page();
  app.run('state.tracks = [{id: "a", title: "Scars", artist: "Band", duration: 200}]; tracks.set("a", state.tracks[0])');
  assert.equal(app.run('localRecording({title: "Stars", artist: "Band", durationMs: 200000})'), undefined);
  assert.equal(app.run('localRecording({title: "Scars (Remastered)", artist: "Band", durationMs: 200000}).id'), 'a');
});

test('Settings shows a newer Hum, installs it on request and says what went wrong', async () => {
  const app = page();
  await wait();
  const about = () => app.run('settingsSection = "about"; settingsPage()');
  app.run('humUI.updateStatus({installed: "0.1.0", available: null, notes: "", checking: false, progress: null, message: "You’re up to date."})');
  assert.match(about(), /Version 0\.1\.0.*You’re up to date\.[^]*Check for Updates/);
  assert.equal(app.$('win').classList.contains('has-update'), false);
  app.run('actions.checkUpdate()');
  assert.equal(app.posts.at(-1).action, 'checkUpdate');

  app.run('settingsSection = "playback"');
  app.run('go("home"); humUI.updateStatus({installed: "0.1.0", available: "0.2.0", notes: "Better <b>sound</b>.", checking: false, progress: null, message: ""})');
  assert.equal(app.$('win').classList.contains('has-update'), true);
  assert.match(app.$('toast').textContent, /0\.2\.0 is available/);
  assert.equal(app.run('settingsSection'), 'about', 'Settings opens on the update');
  assert.match(about(), /Hum 0\.2\.0 is available[^]*Better &lt;b&gt;sound&lt;\/b&gt;\.[^]*You have 0\.1\.0/);
  app.run('actions.installUpdate({})');
  assert.equal(app.posts.at(-1).action, 'installUpdate');

  app.run('humUI.updateStatus({...update, progress: 40})');
  assert.match(about(), /Downloading 0\.2\.0… 40%/);
  assert.doesNotMatch(about(), /data-do="(installUpdate|checkUpdate)"/);
  app.run('humUI.updateStatus({...update, progress: null, message: "The update did not arrive intact. Try again."})');
  assert.match(about(), /did not arrive intact[^]*data-do="installUpdate"/);
});

test('a saved song without a picture uses its YouTube frame', () => {
  const app = page();
  const frame = 'https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg';
  assert.equal(app.run("coverOf({id: 'yt:abcdefghijk', artwork: ''})"), frame);
  assert.match(app.run("onlineEntry('youtube', {id: 'yt:abcdefghijk', title: 'Song', artwork: ''}).art"), /i\.ytimg\.com\/vi\/abcdefghijk/);
  assert.equal(app.run("coverOf({id: 'yt:abcdefghijk', artwork: 'https://lh3.googleusercontent.com/a'})"), 'https://lh3.googleusercontent.com/a');
  assert.equal(app.run("coverOf({id: 'T'.repeat(22), provider: 'spotify', artwork: ''})"), '');
  assert.match(app.run("artworkUrl(coverOf({id: 'yt:abcdefghijk'}), 544)"), /maxresdefault/);
});

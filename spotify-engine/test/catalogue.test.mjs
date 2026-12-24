import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';

const script = fs.readFileSync(new URL('../../app/src/main/assets/spotify/catalogue.js', import.meta.url), 'utf8');
const seed = 'a'.repeat(22), next = 'b'.repeat(22), playlist = 'c'.repeat(22);
const music = id => ({uri: `spotify:track:${id}`, name: 'Afterimage', artists: {items: [{profile: {name: 'Mira'}}]},
  duration: {totalMilliseconds: 180000}, albumOfTrack: {coverArt: {sources: [
    {url: 'https://i.scdn.co/image/small', width: 64}, {url: 'https://i.scdn.co/image/large', width: 640}]}}});
function page({anonymous = false, failure = false, origin = 'https://open.spotify.com', topFrame = true, assetFailureOnce = false, missingFlag = false, currentRoot = false, missingUserId = false, meUnauthorized = false, repeatedSongs = false, otherAssets = 0, bundlePadding = 0, answers = {}} = {}) {
  const events = new Map(), calls = [], messages = [], fetches = [];
  const catalogue = {
    home: {data: {home: {sectionContainer: {sections: {items: [
      {data: {title: {text: 'Made for you'}, items: [{data: {uri: `spotify:playlist:${playlist}`, name: 'Daily mix'}}]}},
      {data: {__typename: 'HomePromotionShelf', title: {text: 'Promotion'}, items: [music(next)]}}
    ]}}}}},
    fetchPlaylistContents: {data: {playlistV2: {content: {totalCount: 3, items: [{itemV2: {data: music(seed)}}, {itemV2: {data: music(next)}}]},
      unrelated: music('d'.repeat(22))}}},
    getAlbum: {data: {albumUnion: {name: 'An album', coverArt: {sources: [{url: 'https://i.scdn.co/image/album-large', width: 640}]},
      tracksV2: {totalCount: 1, items: [{track: {...music(next), albumOfTrack: undefined}}]}}}},
    getTrack: {data: {trackUnion: {...music(next), artists: undefined, firstArtist: {items: [{profile: {name: 'Mira'}}]}, otherArtists: {items: [{profile: {name: 'Guest'}}]}}}},
    searchTracks: {data: {searchV2: {tracksV2: {items: [{item: {data: music(seed)}}]}}}},
    // The web player wraps library rows as {_uri, data}; a saved song's data carries no uri of its own.
    fetchLibraryTracks: ({offset}) => ({data: {me: {library: {tracks: {totalCount: 2, pagingInfo: {offset, limit: 30},
      items: [{addedAt: {isoString: '2026-01-01'}, track: {_uri: `spotify:track:${offset === 0 ? seed : next}`, data: {...music(seed), uri: undefined}}}]}}}}}),
    libraryV3: ({filters, offset}) => filters[0] === 'Albums'
      ? {data: {me: null}, errors: [{message: 'Exception while fetching data (/me/libraryV3) : upstream failure'}]}
      : {data: {me: {libraryV3: {__typename: 'LibraryPage', totalCount: offset + 3, items: [
        {item: {__typename: 'LibraryFolderResponseWrapper', _uri: 'spotify:user:private-user:folder:abc', data: {name: 'A folder'}}},
        {item: {__typename: 'PlaylistResponseWrapper', _uri: `spotify:playlist:${playlist}`, data: {__typename: 'Playlist', uri: `spotify:playlist:${playlist}`, name: 'My library playlist',
          images: {items: [{sources: [{url: 'https://mosaic.scdn.co/640/cover', width: 640}]}]}}}}]}}}},
    profileAttributes: () => meUnauthorized
      ? {data: {me: null}, errors: [{message: 'Exception while fetching data (/me) : User is not authorized'}]}
      : {data: {me: {profile: {username: 'verified-self', name: 'Listener'}}}},
    ...answers
  };
  const registry = new Map();
  registry.set(Symbol('TokenProvider'), {getToken: async () => ({accessToken: 'PRIVATE_BEARER', ...(missingFlag ? {} : {isAnonymous: anonymous})})});
  registry.set(Symbol('UserAPI'), {getUser: async () => ({displayName: 'Listener', ...(missingUserId ? {} : {username: 'private-user'})})});
  const platform = {getRegistry: () => ({_map: registry, resolve: key => registry.get(key)}),
    getGraphQLLoader: () => async (definition, variables) => {
      calls.push({definition, variables});
      if (failure) throw Error('PRIVATE_BEARER cookie=SECRET');
      const answer = catalogue[definition.name];
      return typeof answer === 'function' ? answer(variables) : answer;
    }};
  const root = {__reactContainer$test: {memoizedProps: {value: platform}}, querySelectorAll: () => []};
  if (currentRoot) { const active = root.__reactContainer$test; root.__reactContainer$test = {stateNode: {current: active}, alternate: active}; active.alternate = root.__reactContainer$test; }
  if (repeatedSongs) catalogue.fetchPlaylistContents.data.playlistV2.content.items.splice(1, 0, {itemV2: {data: music(seed)}});
  const bundle = 'https://open.spotifycdn.com/cdn/build/web-player/web-player.test.js';
  const searchBundle = 'https://open.spotifycdn.com/cdn/build/web-player/xpui-routes-search.test.js';
  const declarations = Buffer.from(JSON.stringify({search: searchBundle})).toString('base64');
  const window = {addEventListener: (name, handler) => events.set(name, handler)}; window.top = topFrame ? window : {};
  const others = Array.from({length: otherAssets}, (_, i) => `https://open.spotifycdn.com/cdn/build/web-player/${1000 + i}.test.js`);
  const document = {body: root, scripts: [...others, bundle].map(src => ({src})), addEventListener: () => {}, querySelectorAll: () => [],
    getElementById: id => id === 'main' ? root : id === '__CDN_FILE_URLS__' ? {textContent: declarations} : null};
  const fetch = async (url, options) => {
    fetches.push({url, options});
    assert(!url.startsWith('https://api.spotify.com/'), 'The public Web API refuses web-player sign-ins and must not be called');
    if (url.startsWith('https://spclient.wg.spotify.com/inspiredby-mix/')) return {ok: true, json: async () => ({mediaItems: [{uri: `spotify:playlist:${playlist}`}]})};
    assert(url === bundle || url === searchBundle || others.includes(url), 'Only published Spotify build assets may be inspected');
    assert(options.signal instanceof AbortSignal, 'Asset fetches have a bounded abort deadline');
    if (assetFailureOnce && url === bundle) { assetFailureOnce = false; throw Error('temporary unavailable build asset'); }
    const names = others.includes(url) ? [] : url === searchBundle ? ['searchTracks'] : ['home', 'fetchPlaylistContents', 'getAlbum', 'getTrack', 'fetchLibraryTracks', 'libraryV3', 'profileAttributes'];
    return {ok: true, headers: {get: () => null}, text: async () => names.map(name => `new Q("${name}","query","${'a'.repeat(64)}")`).join(';') + (url === bundle ? ' '.repeat(bundlePadding) : '')};
  };
  vm.runInNewContext(script, {window, document, location: {origin}, performance: {getEntriesByType: () => []},
    fetch, URL, setTimeout, clearTimeout, AbortController, Date, atob: value => Buffer.from(value, 'base64').toString('binary')});
  const port = {postMessage: value => messages.push(JSON.parse(value)), start() {}};
  const bind = (overrides = {}) => events.get('message')?.({origin: '', source: null, isTrusted: true,
    data: 'rtensor-spotify-catalogue', ports: [port], ...overrides});
  bind();
  const request = async (operation, args = {}) => {
    const id = randomUUID(); await port.onmessage({data: JSON.stringify({id, operation, args})});
    const result = messages.find(message => message.id === id); assert(result); return result;
  };
  return {port, bind, events, request, calls, fetches, messages, root};
}

test('profile returns no cookie, token or player-control surface', async () => {
  const p = page(); const result = await p.request('profile');
  assert.deepEqual(result.result, {name: 'Listener'});
  assert(!JSON.stringify(result).includes('PRIVATE_BEARER'));
  assert.equal(p.fetches.length, 0);
});

test('library retains available songs and reports inaccessible sections while paging', async () => {
  const p = page();
  const first = (await p.request('library')).result;
  assert.deepEqual(first.unavailable, ['Your albums']);
  assert.equal(first.sections.find(section => section.key === 'tracks').items[0].id, seed);
  assert.deepEqual(first.offsets, {tracks: 1, playlists: 2});
  assert.equal(first.sections.find(section => section.key === 'tracks').items[0].artist, 'Mira');
  const playlists = first.sections.find(section => section.key === 'playlists').items;
  assert.deepEqual(playlists.map(row => [row.title, row.artwork]), [['My library playlist', 'https://mosaic.scdn.co/640/cover']]);
  const start = p.calls.length;
  const second = (await p.request('library', {offsets: {tracks: first.offsets.tracks}})).result;
  assert.equal(second.sections[0].items[0].id, next);
  assert.equal(second.hasMore, false);
  assert.equal(JSON.stringify(p.calls.slice(start).map(call => [call.definition.name, call.variables])), JSON.stringify([['fetchLibraryTracks', {offset: 1, limit: 30}]]));
  assert(p.calls.every(call => call.definition.operation === 'query'));
});
test('anonymous accounts cannot read personalized metadata', async () => {
  const p = page({anonymous: true});
  assert.equal((await p.request('home')).error, 'AUTH_REQUIRED');
  assert.equal(p.calls.length, 0);
});
test('home preserves provider rows, filters promotions and shares operation discovery', async () => {
  const p = page(); const [home, search] = await Promise.all([p.request('home'), p.request('search', {query: 'Afterimage Mira'})]);
  assert.equal(home.result.sections.length, 1); assert.equal(home.result.sections[0].title, 'Made for you');
  assert.equal(home.result.sections[0].items[0].id, playlist);
  assert.equal(search.result.items[0].id, seed);
  assert.equal(p.fetches.length, 2, 'Concurrent queries inspect each current build asset once');
  assert(p.calls.every(call => call.definition.operation === 'query'));
});
test('collection reads the requested track list only, preserves order and advances raw paging', async () => {
  const p = page(); const result = await p.request('collection', {uri: `spotify:playlist:${playlist}`});
  assert.deepEqual(result.result.items.map(t => t.id), [seed, next]);
  assert.equal(result.result.nextOffset, 2); assert.equal(result.result.items[0].artwork, 'https://i.scdn.co/image/large');
});
test('radio uses Spotify radio metadata and never relays its bearer credential', async () => {
  const p = page(); const result = await p.request('radio', {id: seed});
  const radio = p.fetches.find(f => f.url.includes('/seed_to_playlist/'));
  assert(radio.url.includes(`spotify:track:${seed}`));
  assert.equal(radio.options.headers.Authorization, 'Bearer PRIVATE_BEARER');
  assert.equal(result.result.items.length, 2); assert(!JSON.stringify(result).includes('PRIVATE_BEARER'));
});
test('invalid identifiers and mutation/player commands cannot reach provider APIs', async () => {
  const p = page();
  for (const [operation, args] of [['radio', {id: '../user?secret'}], ['collection', {uri: 'https://attacker.example'}], ['player.play', {}], ['library.remove', {}]]) {
    assert.equal((await p.request(operation, args)).error, 'BAD_REQUEST');
  }
  assert.equal(p.calls.length, 0); assert.equal(p.fetches.length, 0);
});
test('provider exceptions are reduced to safe error codes', async () => {
  const p = page({failure: true}); const result = await p.request('home');
  assert.equal(result.error, 'CATALOGUE_UNAVAILABLE'); assert(!JSON.stringify(result).includes('SECRET'));
});
test('bridge is absent off-origin/in subframes and rejects forged message channels', () => {
  assert.equal(page({origin: 'https://attacker.example'}).events.size, 0);
  assert.equal(page({topFrame: false}).events.size, 0);
  for (const event of [{origin: 'https://attacker.example'}, {source: {}}, {isTrusted: false}]) {
    const p = page(); const other = {}; p.bind({...event, ports: [other]}); assert.equal(other.onmessage, undefined);
  }
});

test('a transient build-asset failure can be retried without losing the account', async () => {
  const p = page({assetFailureOnce: true});
  assert.equal((await p.request('home')).error, 'PAGE_CHANGED');
  assert.equal((await p.request('home')).result.sections[0].title, 'Made for you');
});

test('track details combine firstArtist and otherArtists without losing recording metadata', async () => {
  const p=page(); const result=await p.request('collection', {uri:`spotify:track:${next}`});
  assert.equal(result.result.items.length,1);
  assert.equal(result.result.items[0].artist,'Mira, Guest');
  assert.equal(result.result.items[0].durationMs,180000);
});

test('sign-in discovers the current React root and tolerates root alternates without cycling', async () => {
  const p = page({currentRoot: true}); assert.equal((await p.request('profile')).result.name, 'Listener');
});
test('missing anonymity flag requires successful canonical self-profile verification', async () => {
  const p = page({missingFlag: true}); assert.equal((await p.request('profile')).result.name, 'Listener');
  assert.equal(p.calls.at(-1).definition.name, 'profileAttributes');
  assert(!JSON.stringify(p.messages).includes('PRIVATE_BEARER'));
  assert.equal((await page({missingFlag: true, meUnauthorized: true}).request('profile')).error, 'AUTH_REQUIRED');
});
test('a display name alone cannot confirm an account', async () => {
  assert.equal((await page({missingUserId: true, meUnauthorized: true}).request('profile')).error, 'AUTH_REQUIRED');
});
test('profile refresh follows a replacement post-login page context', async () => {
  const p = page({anonymous: true}); assert.equal((await p.request('profile')).error, 'AUTH_REQUIRED');
  const registry = new Map([[Symbol('TokenProvider'), {getToken: async () => ({accessToken: 'PRIVATE_BEARER', isAnonymous: false})}],
    [Symbol('UserAPI'), {getUser: async () => ({username: 'confirmed-user', displayName: 'Connected listener'})}]]);
  p.root.__reactContainer$test.memoizedProps.value = {getRegistry: () => ({_map: registry, resolve: k => registry.get(k)}), getGraphQLLoader: () => {}};
  assert.equal((await p.request('profile')).result.name, 'Connected listener');
});
test('playlist import preserves repeated occurrences and uses consumed rows for pagination', async () => {
  const p = page({repeatedSongs: true}); const result = await p.request('collection', {uri: `spotify:playlist:${playlist}`, preserveOccurrences: true});
  assert.deepEqual(result.result.items.map(i => i.id), [seed, seed, next]); assert.equal(result.result.nextOffset, -1);
});
test('account playlist reads use a bounded native offset without following remote next URLs', async () => {
  const p = page(); const result = await p.request('playlists', {offset: 50});
  assert.equal(result.result.items[0].title, 'My library playlist'); assert.equal(result.result.nextOffset, 52);
  assert.equal(JSON.stringify([p.calls.at(-1).variables.limit, p.calls.at(-1).variables.offset, p.calls.at(-1).variables.filters]), JSON.stringify([50, 50, ['Playlists']]));
  assert.equal((await p.request('playlists', {offset: -1})).error, 'BAD_REQUEST');
});
const library = (...rows) => ({order}) => order === 'Recently Added' || order === null
  ? {data: {me: {libraryV3: {__typename: 'LibraryPage', totalCount: rows.length, items: rows.map(([letter, name, day, pinned = false]) => ({pinned,
    addedAt: day && {isoString: `2026-12-${day}T08:00:00Z`}, item: {_uri: `spotify:playlist:${letter.repeat(22)}`, data: {name}}}))}}}}
  : {data: {me: {libraryV3: {__typename: 'LibraryInvalidSortOrderIdError', invalidSortOrderId: order}}}};
test('the newest playlist leads, ahead of pinned, foldered and recently played ones', async () => {
  const p = page({answers: {libraryV3: library(['p', 'Pinned long ago', '01', true], ['f', 'In a folder', '03'], ['n', 'Made today', '24'], ['u', 'No date', null], ['o', 'Last week', '17'])}});
  const {result} = await p.request('playlists');
  assert.deepEqual([...result.items].map(row => row.title), ['Made today', 'Last week', 'In a folder', 'Pinned long ago', 'No date']);
  assert.equal(result.items[0].addedAt, Date.parse('2026-12-24T08:00:00Z'));
  assert.equal(p.calls.at(-1).variables.order, 'Recently Added');
  assert.equal((await p.request('library')).result.sections.find(row => row.key === 'playlists').items[0].title, 'Made today');
});
test('playlists still load if Spotify drops that sort order', async () => {
  const known = library(['n', 'Made today', '24']);
  const p = page({answers: {libraryV3: args => known(args.order === null ? args : {order: 'Gone'})}});
  assert.equal((await p.request('playlists')).result.items[0].title, 'Made today');
  assert.deepEqual(p.calls.map(call => call.variables.order), ['Recently Added', null]);
});
test('queries are still found when the player loads more files than are inspected', async () => {
  const p = page({otherAssets: 40}); const [home, search] = await Promise.all([p.request('home'), p.request('search', {query: 'Afterimage Mira'})]);
  assert.equal(home.result.sections[0].title, 'Made for you'); assert.equal(search.result.items[0].id, seed);
  assert(p.fetches.length <= 24);
});
test('the main bundle is read even though it is larger than 5 MB', async () => {
  const p = page({bundlePadding: 6000000});
  assert.equal((await p.request('home')).result.sections[0].title, 'Made for you');
});
test('songs in an album carry the album cover, which Spotify sends once for the album', async () => {
  const result = (await page().request('collection', {uri: `spotify:album:${playlist}`})).result;
  assert.deepEqual(result.items.map(row => [row.id, row.artwork]), [[next, 'https://i.scdn.co/image/album-large']]);
});
test('only the files needed for a query are read, and later queries still find theirs', async () => {
  const p = page({otherAssets: 30});
  assert.equal((await p.request('home')).ok, true);
  const first = p.fetches.length;
  assert(first < 24, `read ${first} files for one query`);
  assert.equal((await p.request('search', {query: 'Afterimage'})).ok, true);
  assert.equal(new Set(p.fetches.map(f => f.url)).size, p.fetches.length, 'no file is read twice');
});
test('search puts an artist\'s songs from this year near the top and brings playlists', async () => {
  const p = page(); const r = await p.request('search', {query: 'mira', recent: true});
  assert.equal(r.ok, true, r.error);
  const terms = p.calls.filter(c => c.definition.name === 'searchTracks').map(c => c.variables.searchTerm);
  assert.equal(terms[0], 'mira'); assert.match(terms[1], /^artist:"mira" year:\d{4}(-\d{4})?$/);
  assert.equal(new Set(r.result.items.map(i => i.title + i.artist)).size, r.result.items.length);
  assert(Array.isArray(r.result.playlists));
});

/* Music's read-only Spotify catalogue bridge. No player commands or audio access. */
(() => {
  'use strict';
  if (location.origin !== 'https://open.spotify.com' || window.top !== window) return;
  if (window.__rtensorCatalogue) return;
  window.__rtensorCatalogue = true;
  const idPattern = /^[A-Za-z0-9]{22}$/;
  const uriPattern = /^spotify:(track|playlist|album):[A-Za-z0-9]{22}$/;
  const operations = new Map();
  let provider;
  const scanned = new Set();
  let definitionWork = Promise.resolve();
  const pause = () => document.querySelectorAll('audio,video').forEach(media => { try { media.pause(); } catch {} });
  document.addEventListener('playing', pause, true);
  pause();

  function discover() {
    const visited = new Set(), todo = [];
    for (const el of [document.getElementById('main'), document.getElementById('root'), document.body].filter(Boolean)) {
      for (const node of [el, ...el.querySelectorAll('*')].slice(0, 1200)) {
        for (const key of Object.keys(node)) if (key.startsWith('__reactContainer$') || key.startsWith('__reactFiber$')) todo.push(node[key]);
      }
    }
    let cursor = 0;
    while (cursor < todo.length && visited.size < 20000) {
      const fiber = todo[cursor++];
      if (!fiber || visited.has(fiber)) continue;
      visited.add(fiber);
      if (fiber.stateNode?.current && fiber.stateNode.current !== fiber) { todo.push(fiber.stateNode.current); continue; }
      const value = fiber.memoizedProps?.value;
      if (value && typeof value.getRegistry === 'function' && typeof value.getGraphQLLoader === 'function') return value;
      if (fiber.child) todo.push(fiber.child);
      if (fiber.sibling) todo.push(fiber.sibling);
      if (fiber.stateNode?.current) todo.push(fiber.stateNode.current);

    }
    return null;
  }
  async function platform() {
    const current = discover();
    if (current) { provider = current; return current; }

    const until = Date.now() + 22000;
    do {
      const found = discover();
      if (found) { provider = found; return found; }
      await new Promise(resolve => setTimeout(resolve, 300));
    } while (Date.now() < until);
    throw Error('PAGE_CHANGED');
  }
  async function service(name) {
    const registry = (await platform()).getRegistry();
    for (const key of registry._map.keys()) if (key?.description === name) return registry.resolve(key);
    throw Error('PAGE_CHANGED');
  }
  async function auth() {
    const token = await (await service('TokenProvider')).getToken();
    if (typeof token?.accessToken !== 'string' || !token.accessToken || token.isAnonymous === true) throw Error('AUTH_REQUIRED');
    return token;
  }
  const path = (object, keys) => keys.split('.').reduce((value, key) => value?.[key], object);
  function art(object) {
    const sources = [path(object, 'coverArt.sources'), path(object, 'albumOfTrack.coverArt.sources'), path(object, 'album.images'),
      path(object, 'images.items.0.sources'), path(object, 'images.sources'), object?.images].flat().filter(Boolean);
    return sources.filter(image => {
      try { const url = new URL(image.url); return url.protocol === 'https:' && !url.username && !url.password &&
        (!url.port || url.port === '443') && /\.(?:scdn\.co|spotifycdn\.com)$/.test(url.hostname); } catch { return false; }
    })
      .sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url || '';
  }
  function item(object) {
    if (!object || typeof object !== 'object' || !uriPattern.test(object.uri || '')) return null;
    const [, kind, id] = object.uri.split(':');
    const title = typeof object.name === 'string' ? object.name : object.name?.text || object.title?.text || object.title;
    if (typeof title !== 'string' || !title.trim()) return null;
    const declared = object.artists?.items || object.artists;
    const artists = Array.isArray(declared) ? declared : [...(object.firstArtist?.items || []), ...(object.otherArtists?.items || [])];
    const artist = Array.isArray(artists) ? artists.map(a => a.profile?.name || a.name || '').filter(Boolean).join(', ') : '';
    return {id, kind, title: title.slice(0, 512), artist: artist.slice(0, 512), artwork: art(object),
      durationMs: object.duration?.totalMilliseconds || object.duration_ms || object.trackDuration?.totalMilliseconds || 0,
      ...(Number.isFinite(object.addedAt) ? {addedAt: object.addedAt} : {})};
  }
  function collect(root, wanted) {
    const out = [], seen = new Set(), todo = [root];
    let cursor = 0;
    while (cursor < todo.length && cursor < 12000 && out.length < 80) {
      const node = todo[cursor++];
      if (!node || typeof node !== 'object') continue;
      const parsed = item(node);
      if (parsed && wanted.includes(parsed.kind) && !seen.has(parsed.id)) {
        seen.add(parsed.id); out.push(parsed);
        // An album card's nested artist/preview must not become another feed item.
        continue;
      }
      for (const value of Object.values(node)) if (value && typeof value === 'object') {
        if (Array.isArray(value)) todo.push(...value); else todo.push(value);
      }
    }
    return out;
  }
  async function loadDefinitions(wanted) {
    let declared = [];
    try {
      const text = document.getElementById('__CDN_FILE_URLS__')?.textContent || '';
      declared = Object.values(JSON.parse(text.trim().startsWith('{') ? text : atob(text)));
    } catch {}
    const urls = [...new Set([...Array.from(document.scripts, s => s.src),
      ...performance.getEntriesByType('resource').map(r => r.name),
      ...declared.filter(url => typeof url === 'string' && /xpui-routes-search\./.test(url))])]
      .filter(url => /^https:\/\/open\.spotifycdn\.com\/cdn\/build\/web-player\/[^?#]+\.js(?:\?.*)?$/.test(url))
      // The player loads more files than are inspected: its main and search bundles hold the queries, so they go first.
      .map(url => [/\/(?:web-player|xpui-routes-search)\.[^/]*$/.test(url) ? 0 : 1, url]).sort((a, b) => a[0] - b[0])
      .map(entry => entry[1]).filter(url => !scanned.has(url)).slice(0, 24);
    let cursor = 0, total = 0;
    const abort = new AbortController(), deadline = setTimeout(() => abort.abort(), 20000);
    try { await Promise.all([0, 1, 2].map(async () => {
      // The first files usually hold the query, so the rest are not read until something needs them.
      while (cursor < urls.length && !abort.signal.aborted && !operations.has(wanted)) {
        const url = urls[cursor++];
        let text;
        try {
          const response = await fetch(url, {credentials: 'omit', signal: abort.signal});
          if (!response.ok) continue;
          text = Number(response.headers.get('content-length') || 0) > 16000000 ? null : await response.text();
        } catch { continue; }
        // Spotify's main bundle alone is over 5 MB; an oversized file is skipped without stopping the others.
        if (text === null || text.length > 16000000) { scanned.add(url); continue; }
        total += text.length;
        if (total > 48000000) break;
        // Current public web bundles declare persisted operations as constructor arguments.
        for (const match of text.matchAll(/\(\s*["']([A-Za-z][A-Za-z0-9_]*)["']\s*,\s*["']query["']\s*,\s*["']([a-f0-9]{64})["']/g)) {
          operations.set(match[1], match[2]);
        }
        scanned.add(url);
        if (operations.has(wanted)) abort.abort();
      }
    })); } finally { clearTimeout(deadline); }
  }
  // One search of the bundles at a time; requests that arrive together share what it finds.
  function definitions(wanted) {
    const work = definitionWork.then(() => operations.has(wanted) ? undefined : loadDefinitions(wanted));
    definitionWork = work.catch(() => {});
    return work;
  }
  async function query(name, variables, lenient = false) {
    await auth();
    if (!operations.has(name)) await definitions(name);
    const hash = operations.get(name);
    if (!hash) throw Error('PAGE_CHANGED');
    const loader = (await platform()).getGraphQLLoader();
    const response = await loader({name, operation: 'query', sha256Hash: hash, value: null}, variables);
    if (response?.errors?.length) {
      if (response.errors.some(error => /not authori[sz]ed/i.test(error?.message || ''))) throw Error('AUTH_REQUIRED');
      if (!lenient) throw Error('CATALOGUE_UNAVAILABLE');
    }
    return response?.data || response;
  }
  async function collection(uri, offset = 0, preserveOccurrences = false) {
    if (!uriPattern.test(uri)) throw Error('BAD_REQUEST');
    const kind = uri.split(':')[1];
    const name = kind === 'playlist' ? 'fetchPlaylistContents' : kind === 'album' ? 'getAlbum' : 'getTrack';
    const data = await query(name, {uri, offset, limit: 40, locale: '', includeEpisodeContentRatingsV2: true,
      enableWatchFeedEntrypoint: false});
    const source = kind === 'playlist' ? data?.playlistV2?.content : kind === 'album' ? data?.albumUnion?.tracksV2 : null;
    const items = preserveOccurrences && kind !== 'track'
      ? (source?.items || []).flatMap(row => collect(row, ['track']).slice(0, 1)).slice(0, 40)
      : collect(kind === 'track' ? data?.trackUnion : source?.items, ['track']).slice(0, 40);
    // Spotify lists an album's tracks without a cover of their own: they take the album's.
    const cover = kind === 'album' ? art(data?.albumUnion) : '';
    if (cover) for (const entry of items) if (!entry.artwork) entry.artwork = cover;
    if (!items.length && !source) throw Error('CATALOGUE_UNAVAILABLE');
    const consumed = Array.isArray(source?.items) ? source.items.length : 0;
    return {items, title: data?.playlistV2?.name || data?.albumUnion?.name || '', skipped: Math.max(0, consumed - items.length), nextOffset: consumed > 0 && Number(source?.totalCount || 0) > offset + consumed ? offset + consumed : -1};
  }
  // The signed-in account's own music, read with the web player's library queries. Spotify's public
  // Web API (api.spotify.com) answers every web-player sign-in with 429, so it is not used.
  const unwrap = wrapper => wrapper?.data && typeof wrapper.data === 'object'
    ? {...wrapper.data, uri: wrapper.data.uri || wrapper._uri} : wrapper;
  async function shelf(kind, offset, limit) {
    let page, rows;
    if (kind === 'track') {
      page = (await query('fetchLibraryTracks', {offset, limit}))?.me?.library?.tracks;
      rows = (page?.items || []).map(row => unwrap(row?.track));
    } else {
      const playlists = kind === 'playlist';
      const read = async order => (await query('libraryV3', {filters: [playlists ? 'Playlists' : 'Albums'], order, textFilter: null,
        features: [], limit, offset, flatten: playlists, folderUri: null, includeFoldersWhenFlattening: true,
        ...(playlists ? {} : {expandedFolders: []})}))?.me?.libraryV3;
      // Left to itself Spotify sorts by what was played last, which buries a new playlist.
      page = await read('Recently Added');
      if (page?.__typename === 'LibraryInvalidSortOrderIdError') page = await read(null);
      rows = (page?.items || []).map(row => ({...unwrap(row?.item), addedAt: Date.parse(row?.addedAt?.isoString) || 0}));
    }
    if (!Array.isArray(page?.items)) throw Error('CATALOGUE_UNAVAILABLE');
    const consumed = page.items.length;
    // Pinned playlists and folders come ahead of Spotify's order; here the newest leads.
    const items = rows.map(item).filter(value => value?.kind === kind).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    return {items,
      nextOffset: consumed > 0 && Number(page.totalCount || 0) > offset + consumed ? offset + consumed : -1};
  }
  async function request(operation, args) {
    if (operation === 'profile') {
      const token = await auth();
      let user;
      try { user = await (await service('UserAPI')).getUser(); } catch {}
      if (token.isAnonymous !== false || (!user?.username && !user?.id)) {
        // Spotify's public Web API turns away web-player sign-ins, so ask the player's own profile query.
        user = (await query('profileAttributes', {}, true))?.me?.profile;
        if (!user) throw Error('AUTH_REQUIRED');
      }
      const id = user?.username || user?.id;
      const name = user?.displayName || user?.display_name || user?.name || id;
      if (typeof id !== 'string' || !id.trim() || typeof name !== 'string' || !name.trim()) throw Error('AUTH_REQUIRED');
      return {name: name.slice(0, 120)};
    }
    if (operation === 'home') {
      const data = await query('home', {timeZone: args.timeZone || 'UTC', sp_t: '', facet: null,
        sectionItemsLimit: 12, homeEndUserIntegration: 'INTEGRATION_WEB_PLAYER',
        includeEpisodeContentRatingsV2: true, includeHomeChapterVideoCards: false});
      const rows = data?.home?.sectionContainer?.sections?.items || [];
      const sections = rows.filter(row => !/promotion|sponsored|advertisement/i.test(row.data?.__typename || row.__typename || '')).slice(0, 20).map(row => ({title: row.data?.title?.text || row.data?.title?.transformedLabel || row.title?.text || 'Spotify picks',
        items: collect(row, ['playlist', 'album', 'track']).slice(0, 12)})).filter(row => row.items.length);
      if (!sections.length) throw Error('CATALOGUE_UNAVAILABLE');
      return {sections};
    }
    if (operation === 'collection') {
      if (!Number.isSafeInteger(args.offset || 0) || (args.offset || 0) < 0 || (args.offset || 0) > 100000) throw Error('BAD_REQUEST');
      return collection(args.uri, args.offset || 0, args.preserveOccurrences === true);
    }
    if (operation === 'playlists') {
      const offset = args.offset || 0;
      if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000) throw Error('BAD_REQUEST');
      return shelf('playlist', offset, 50);
    }
    if (operation === 'library') {
      // The signed-in account's own music: liked songs, playlists and saved albums (read-only).
      await auth();
      const sources = [
        {key: 'tracks', title: 'Liked songs', kind: 'track'},
        {key: 'playlists', title: 'Your playlists', kind: 'playlist'},
        {key: 'albums', title: 'Your albums', kind: 'album'}
      ];
      const get = async ({key, title, kind}) => {
        const offset = args.offsets == null ? 0 : args.offsets[key];
        if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000) return null;
        try {
          return {key, title, ...await shelf(kind, offset, 30)};
        } catch (error) {
          if (error.message === 'AUTH_REQUIRED') throw error;
          return {key, title, unavailable: true};
        }
      };
      const pages = (await Promise.all(sources.map(get))).filter(Boolean);
      if (pages.length && pages.every(page => page.unavailable)) throw Error('CATALOGUE_UNAVAILABLE');
      const sections = pages.filter(page => page.items?.length).map(({key, title, items}) => ({key, title, items}));
      const offsets = Object.fromEntries(pages.filter(page => page.nextOffset >= 0 || (page.unavailable && args.offsets != null))
        .map(page => [page.key, page.unavailable ? args.offsets[page.key] : page.nextOffset]));
      return {sections, offsets, hasMore: Object.keys(offsets).length > 0,
        unavailable: pages.filter(page => page.unavailable).map(page => page.title)};
    }
    if (operation === 'search') {
      if (typeof args.query !== 'string' || !args.query.trim() || args.query.length > 400) throw Error('BAD_REQUEST');
      const find = async (searchTerm, limit, kind = 'track') => collect(await query(kind === 'track' ? 'searchTracks' : 'searchPlaylists', {searchTerm, offset: 0, limit,
        numberOfTopResults: 5, includeAudiobooks: false, includeArtistHasConcertsField: false, includePreReleases: false}), [kind]).slice(0, limit);
      if (args.recent !== true) return {items: await find(args.query, 10)};
      // Search ranks by popularity, which hides an artist's newest songs. When the words are an artist's
      // name, their songs from this year (and, in early spring, last year) follow the three best results.
      const now = new Date(), year = now.getFullYear(), since = now.getMonth() < 3 ? year - 1 : year;
      const plain = text => text.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      const name = plain(args.query);
      const [best, playlists, fresh] = await Promise.all([find(args.query, 20), find(args.query, 10, 'playlist').catch(() => []),
        find(`artist:"${args.query.replace(/["\s]+/g, ' ').trim()}" year:${since === year ? year : `${since}-${year}`}`, 10).catch(() => [])]);
      const recent = name ? fresh.filter(song => song.artist.split(', ').some(artist => plain(artist) === name)) : [];
      const seen = new Set();
      return {playlists, items: [...best.slice(0, 3), ...recent, ...best.slice(3)].filter(song => {
        const key = plain(song.title) + '|' + plain(song.artist.split(', ')[0]);
        return !seen.has(key) && seen.add(key);
      }).slice(0, 25)};
    }
    if (operation === 'radio') {
      if (!idPattern.test(args.id || '')) throw Error('BAD_REQUEST');
      const token = await auth();
      const response = await fetch(`https://spclient.wg.spotify.com/inspiredby-mix/v2/seed_to_playlist/spotify:track:${args.id}?response-format=json`,
        {headers: {Authorization: `Bearer ${token.accessToken}`}});
      if (!response.ok) throw Error(response.status === 401 ? 'AUTH_REQUIRED' : 'CATALOGUE_UNAVAILABLE');
      const data = await response.json();
      const uri = data?.mediaItems?.find(value => /^spotify:playlist:[A-Za-z0-9]{22}$/.test(value.uri || ''))?.uri;
      if (!uri) throw Error('NO_RADIO');
      return collection(uri);
    }
    throw Error('BAD_REQUEST');
  }
  async function dispatch(raw) {
    let input;
    try {
      if (typeof raw !== 'string' || raw.length > 16384) return null;
      input = JSON.parse(raw);
      if (!/^[a-f0-9-]{36}$/.test(input.id || '')) return null;
      const result = await request(input.operation, input.args || {});
      return JSON.stringify({id: input.id, ok: true, result});
    } catch (error) {
      // Never relay provider exception text, URLs, cookies or bearer tokens.
      const code = ['AUTH_REQUIRED', 'PAGE_CHANGED', 'BAD_REQUEST', 'NO_RADIO'].includes(error.message) ? error.message : 'CATALOGUE_UNAVAILABLE';
      return input?.id ? JSON.stringify({id: input.id, ok: false, error: code}) : null;
    }
  }
  window.addEventListener('message', event => {
    // Native postWebMessage targets this origin but can have an empty sender origin.
    // Other frames cannot provide a null/window source and a trusted native event.
    if (event.isTrusted !== true || !['', 'null', location.origin].includes(event.origin) ||
        (event.source !== null && event.source !== window) || event.data !== 'rtensor-spotify-catalogue' || !event.ports?.[0]) return;
    const port = event.ports[0];
    port.onmessage = async event => {
      const answer = await dispatch(event.data);
      if (answer) port.postMessage(answer);
    };
    port.start?.();
  });
  return dispatch;
})();

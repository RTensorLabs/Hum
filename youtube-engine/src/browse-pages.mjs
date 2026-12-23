import { Parser } from 'youtubei.js/web';
import { homeCursor } from './feed-cursor.mjs';

const fail = (code, message, diagnostic = code) => Object.assign(new Error(message), { code, diagnostic });
const label = value => typeof value === 'string' ? value : value?.simpleText || value?.runs?.map(run => run.text || '').join('') || '';
const nextToken = continuations => (continuations || []).map(item => item.nextContinuationData?.continuation || item.reloadContinuationData?.continuation).find(Boolean) || null;
const itemToken = items => (items || []).map(item => item.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token).find(Boolean) || null;

/**
 * YouTube's newer "view model" items (Speed dial on Home is the first), rolled out to some accounts before others.
 * Read straight from the response into the shape the other items have; the parser has no stable classes for them.
 */
function lockup(model) {
  const meta = model?.metadata?.lockupMetadataViewModel;
  const command = model?.rendererContext?.commandContext?.onTap?.innertubeCommand;
  const payload = command?.watchEndpoint || command?.browseEndpoint || command?.watchPlaylistEndpoint;
  const title = meta?.title?.content;
  if (!title || !payload) return null;
  const image = model.contentImage?.thumbnailViewModel || model.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel;
  const page = payload.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType || '';
  const item_type = command.watchEndpoint ? 'song' : command.watchPlaylistEndpoint || /PLAYLIST/.test(page) ? 'playlist'
    : /ALBUM/.test(page) ? 'album' : /ARTIST/.test(page) ? 'artist' : 'browse';
  const detail = (meta.metadata?.contentMetadataViewModel?.metadataRows || []).flatMap(row => row.metadataParts || []).map(part => part.text?.content).filter(Boolean).join(' • ');
  // A song with no detail keeps an empty subtitle: a placeholder there would be taken for its artist.
  const kind = { playlist: 'Playlist', album: 'Album', artist: 'Artist' }[item_type] || '';
  return { type: 'Lockup', item_type, endpoint: { payload }, title, thumbnails: image?.image?.sources || [], subtitle: detail || kind };
}

/** The new items name no artist. One queue request names them all; without it the songs are still shown. */
async function nameArtists(api, page) {
  const unnamed = page.sections.flatMap(section => section.contents).filter(node => node?.type === 'Lockup' && node.endpoint.payload.videoId);
  if (!unnamed.length) return page;
  try {
    const response = await api.actions.execute('/music/get_queue', { client: 'YTMUSIC', videoIds: [...new Set(unnamed.map(node => node.endpoint.payload.videoId))] });
    const found = new Map();
    for (const data of response.data?.queueDatas || []) {
      const content = data.content || {};
      const video = content.playlistPanelVideoRenderer || content.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer;
      if (video?.videoId) found.set(video.videoId, video);
    }
    for (const node of unnamed) {
      const video = found.get(node.endpoint.payload.videoId);
      if (!video) continue;
      const runs = video.longBylineText?.runs || [];
      const linked = runs.filter(run => run.navigationEndpoint?.browseEndpoint?.browseId?.startsWith('UC'));
      node.artists = (linked.length ? linked : runs.slice(0, 1)).map(run => ({ name: run.text }));
      const seconds = label(video.lengthText).split(':').reduce((total, part) => total * 60 + Number(part), 0);
      if (Number.isFinite(seconds) && seconds > 0) node.duration = { seconds };
    }
  } catch { /* Artists are filled in when a song is played. */ }
  return page;
}

/** One shelf's items in their order. An item that cannot be read is left out, never the whole page. */
function items(nodes) {
  return nodes.flatMap(node => {
    if (node?.lockupViewModel) return lockup(node.lockupViewModel) || [];
    try { return [...Parser.parseArray([node])]; } catch { return []; }
  });
}

/** Read content containers, not menus or unrelated response metadata. Continuations need no Home tab. */
export function readBrowsePage(data, { continuation: following = false } = {}) {
  let contents, cursor;
  const shelfContinuation = data?.continuationContents?.musicShelfContinuation || data?.continuationContents?.gridContinuation;
  const continuation = data?.continuationContents?.sectionListContinuation
    || (shelfContinuation && { contents: [{ musicShelfRenderer: { contents: shelfContinuation.contents || shelfContinuation.items || [] } }], continuations: shelfContinuation.continuations });
  if (continuation) {
    contents = continuation.contents || [];
    cursor = nextToken(continuation.continuations) || itemToken(contents);
  } else {
    const actions = [...(data?.onResponseReceivedActions || []), ...(data?.onResponseReceivedEndpoints || []), ...(data?.onResponseReceivedCommands || [])]
      .map(action => action.appendContinuationItemsAction || action.reloadContinuationItemsCommand).filter(Boolean);
    if (actions.length) {
      contents = actions.flatMap(action => action.continuationItems || []);
      cursor = itemToken(contents);
    } else {
      const root = data?.contents;
      const tabs = root?.singleColumnBrowseResultsRenderer?.tabs || root?.twoColumnBrowseResultsRenderer?.tabs || [];
      const tab = tabs.map(node => node.tabRenderer).find(tab => tab?.selected) || (tabs.length === 1 ? tabs[0].tabRenderer : null);
      const list = tab?.content?.sectionListRenderer || root?.sectionListRenderer;
      // A page that follows another and carries no content is where the feed ends, not a failure.
      if (!list && following) return { sections: [], has_continuation: false, page: { continuation_contents: { continuation: null } } };
      if (!list || !Array.isArray(list.contents)) throw fail('BROWSE_RESPONSE', 'YouTube returned a page Music could not read. Your loaded music is kept. Retry or check for an update.', 'browse response has no supported content container');
      contents = list.contents;
      cursor = nextToken(list.continuations) || itemToken(contents);
    }
  }
  const shelves = [];
  function collect(nodes, depth = 0) {
    if (depth > 12) return;
    for (const node of nodes || []) {
      const nested = node.sectionListRenderer?.contents || node.itemSectionRenderer?.contents;
      if (nested) { collect(nested, depth + 1); continue; }
      const rich = node.richSectionRenderer?.content || node.richItemRenderer?.content;
      if (rich) { collect([rich], depth + 1); continue; }
      for (const [kind, body] of Object.entries(node || {})) {
        if (!/^(music.*Shelf(Renderer|ViewModel)|gridRenderer)$/.test(kind)) continue;
        const entries = body.contents || body.items;
        if (!Array.isArray(entries)) continue;
        const header = body.header && Object.values(body.header).find(value => value?.title || value?.headline);
        shelves.push({ title: label(body.title || header?.title) || header?.headline?.content || (kind === 'gridRenderer' ? 'Browse' : 'From YouTube Music'), contents: items(entries) });
      }
    }
  }
  collect(contents);
  return { sections: shelves, has_continuation: !!cursor, page: { continuation_contents: { continuation: cursor } } };
}

export async function fetchBrowsePage(api, id, params = '') {
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(id || '') || typeof params !== 'string' || params.length > 8192)
    throw fail('BROWSE_TARGET', 'Choose a valid YouTube Music category.');
  const response = await api.actions.execute('/browse', { client: 'YTMUSIC', browseId: id, ...(params ? { params } : {}) });
  if (!response.success) throw fail('BROWSE_REQUEST', 'YouTube Music could not load this category. Retry or reconnect your account.');
  return nameArtists(api, readBrowsePage(response.data));
}

export async function fetchBrowseContinuation(api, page) {
  const cursor = homeCursor(page);
  if (!cursor) return { sections: [], has_continuation: false, page: { continuation_contents: { continuation: null } } };
  const response = await api.actions.execute('/browse', { client: 'YTMUSIC', continuation: cursor });
  if (!response.success) throw fail('FEED_REQUEST', 'YouTube Music could not load the next page. Your loaded music is kept.');
  return nameArtists(api, readBrowsePage(response.data, { continuation: true }));
}

/** The category chips above YouTube Music's Home, read from the raw page: title → browse target. */
export function readHomeChips(data) {
  const tabs = data?.contents?.singleColumnBrowseResultsRenderer?.tabs || [];
  const list = tabs.map(node => node.tabRenderer).find(tab => tab?.selected || tabs.length === 1)?.content?.sectionListRenderer;
  return (list?.header?.chipCloudRenderer?.chips || []).map(chip => chip.chipCloudChipRenderer).filter(Boolean)
    .map(chip => ({ title: label(chip.text), endpoint: chip.navigationEndpoint?.browseEndpoint }))
    .filter(chip => chip.title && chip.endpoint?.browseId);
}

/**
 * Home read without YouTube.js's HomeFeed, which rejects the whole page when YouTube adds a shelf type it does not
 * know yet (for example the signed-in "Speed dial" grid). Shelves Music cannot read are skipped, not fatal.
 */
export async function fetchHomePage(api, filter = null, chips = null) {
  let available = chips;
  if (!available || !filter) {
    const response = await api.actions.execute('/browse', { client: 'YTMUSIC', browseId: 'FEmusic_home' });
    if (!response.success) throw fail('FEED_REQUEST', 'YouTube Music could not load Home. Retry or reconnect your account.');
    available = readHomeChips(response.data);
    if (!filter) return { page: await nameArtists(api, readBrowsePage(response.data)), chips: available };
  }
  const chip = available.find(chip => chip.title === filter);
  if (!chip) throw fail('FEED_FILTER', 'This YouTube Music category is no longer available. Choose All to load the current categories.');
  const page = await fetchBrowsePage(api, chip.endpoint.browseId, chip.endpoint.params || '');
  return { page, chips: available };
}

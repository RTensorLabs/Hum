import test from 'node:test';
import assert from 'node:assert/strict';
import { readBrowsePage, fetchBrowsePage, fetchBrowseContinuation, fetchHomePage } from '../src/browse-pages.mjs';
import { sections } from '../src/mapping.mjs';
const watch = id => ({ watchEndpoint: { videoId: id, watchEndpointMusicSupportedConfigs: { watchEndpointMusicConfig: { musicVideoType: 'MUSIC_VIDEO_TYPE_ATV' } } } });
const song = (id, title) => ({ musicTwoRowItemRenderer: { title: { simpleText: title }, navigationEndpoint: watch(id), subtitle: { simpleText: 'Artist' }, thumbnailRenderer: { musicThumbnailRenderer: { thumbnail: { thumbnails: [] } } } } });
const shelf = { musicCarouselShelfRenderer: { header: { musicCarouselShelfBasicHeaderRenderer: { title: { simpleText: 'Next page' } } }, contents: [song('aaaaaaaaaaa', 'First'), song('bbbbbbbbbbb', 'Second')] } };
const sparse = { continuationContents: { sectionListContinuation: { contents: [shelf], continuations: [{ nextContinuationData: { continuation: 'NEXT' } }] } } };
const full = contents => ({ contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { selected: true, content: { sectionListRenderer: { contents } } } }] } } });
const button = (name, params) => ({ musicNavigationButtonRenderer: { buttonText: { simpleText: name }, clickCommand: { browseEndpoint: { browseId: 'FEmusic_category', params } } } });
test('a continuation-only response needs no fabricated Home tab and preserves source order', () => {
  const page = readBrowsePage(sparse);
  assert.equal(page.has_continuation, true);
  assert.equal(page.page.continuation_contents.continuation, 'NEXT');
  assert.deepEqual(sections(page)[0].items.map(item => item.title), ['First', 'Second']);
});
test('append actions and endpoint commands expose only their top-level continuation token', () => {
  for (const key of ['onResponseReceivedActions', 'onResponseReceivedEndpoints', 'onResponseReceivedCommands']) {
    const page = readBrowsePage({ [key]: [{ appendContinuationItemsAction: { continuationItems: [shelf, { continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: 'APPEND' } } } }] } }] });
    assert.equal(page.page.continuation_contents.continuation, 'APPEND');
    assert.equal(sections(page)[0].items.length, 2);
  }
});
test('ordinary music shelves and navigation grids are not discarded by a carousel-only filter', () => {
  const page = readBrowsePage(full([{ gridRenderer: { items: [button('Rock', 'ROCK'), button('Pop', 'POP')] } }, { musicShelfRenderer: { title: { simpleText: 'New music' }, contents: [song('aaaaaaaaaaa', 'First')] } }]));
  const mapped = sections(page);
  assert.deepEqual(mapped.map(item => item.title), ['Browse', 'New music']);
  assert.deepEqual(mapped[0].items.map(item => [item.title, item.kind, item.browseId, item.params]), [['Rock', 'browse', 'FEmusic_category', 'ROCK'], ['Pop', 'browse', 'FEmusic_category', 'POP']]);
  assert.notEqual(mapped[0].items[0].id, mapped[0].items[1].id);
});
test('new music shelf wrappers retain playable items without depending on a vendor shelf class', () => {
  const page = readBrowsePage(full([{ musicImmersiveCarouselShelfRenderer: { title: { simpleText: 'From provider' }, contents: [song('aaaaaaaaaaa', 'First')] } }]));
  assert.equal(sections(page)[0].title, 'From provider');
  assert.equal(sections(page)[0].items[0].videoId, 'aaaaaaaaaaa');
});
test('an explicit empty continuation ends the feed; an unknown response reports a format error', () => {
  assert.equal(readBrowsePage({ continuationContents: { sectionListContinuation: { contents: [] } } }).has_continuation, false);
  assert.throws(() => readBrowsePage({ responseContext: {} }), e => e.code === 'BROWSE_RESPONSE' && !e.message.includes('responseContext'));
});
test('a follow-on page with no content ends the feed instead of failing, and shelf continuations are read', async () => {
  assert.deepEqual(readBrowsePage({ responseContext: {} }, { continuation: true }), { sections: [], has_continuation: false, page: { continuation_contents: { continuation: null } } });
  const api = { actions: { execute: async () => ({ success: true, data: { responseContext: {} } }) } };
  assert.equal((await fetchBrowseContinuation(api, { page: { continuation_contents: { continuation: 'CURRENT' } } })).has_continuation, false);
  const more = readBrowsePage({ continuationContents: { musicShelfContinuation: { contents: [song('bbbbbbbbbbb', 'Second')] } } }, { continuation: true });
  assert.equal(sections(more)[0].items[0].videoId, 'bbbbbbbbbbb');
});
test('continuation fetches use the Music client and the existing token, without calling the initial browse', async () => {
  const calls = []; const api = { actions: { execute: async (...args) => { calls.push(args); return { success: true, data: sparse }; } } };
  await fetchBrowseContinuation(api, { page: { continuation_contents: { continuation: 'CURRENT' } } });
  assert.deepEqual(calls, [['/browse', { client: 'YTMUSIC', continuation: 'CURRENT' }]]);
  calls.length = 0;
  assert.equal((await fetchBrowseContinuation(api, { page: {} })).has_continuation, false);
  assert.equal(calls.length, 0);
});
test('category requests preserve browse parameters and reject malformed targets before HTTP', async () => {
  const calls = []; const api = { actions: { execute: async (...args) => { calls.push(args); return { success: true, data: full([shelf]) }; } } };
  await fetchBrowsePage(api, 'FEmusic_category', 'ROCK');
  assert.deepEqual(calls[0], ['/browse', { client: 'YTMUSIC', browseId: 'FEmusic_category', params: 'ROCK' }]);
  await assert.rejects(fetchBrowsePage(api, 'https://untrusted.test'), e => e.code === 'BROWSE_TARGET');
  assert.equal(calls.length, 1);
});
test('failed page acknowledgements keep the previous cursor available for a retry', async () => {
  const previous = { page: { continuation_contents: { continuation: 'CURRENT' } } };
  await assert.rejects(fetchBrowseContinuation({ actions: { execute: async () => ({ success: false }) } }, previous), e => e.code === 'FEED_REQUEST');
  assert.equal(previous.page.continuation_contents.continuation, 'CURRENT');
});

test('Home skips shelf types it cannot read and keeps the category chips', async () => {
  const chip = (title, params) => ({ chipCloudChipRenderer: { text: { runs: [{ text: title }] }, navigationEndpoint: { browseEndpoint: { browseId: 'FEmusic_home', params } } } });
  const grid = { musicGridCarouselShelfViewModel: { header: {}, contents: [{ lockupViewModel: {} }] } };
  const home = { contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { selected: true, content: { sectionListRenderer: {
    header: { chipCloudRenderer: { chips: [chip('Relax', 'R'), chip('Focus', 'F')] } }, contents: [grid, shelf] } } } }] } } };
  const calls = [];
  const api = { actions: { execute: async (path, body) => { calls.push(body); return { success: true, data: home }; } } };
  const first = await fetchHomePage(api);
  assert.deepEqual(first.chips.map(c => c.title), ['Relax', 'Focus']);
  assert.deepEqual(sections(first.page).map(s => s.title), ['Next page']);
  await fetchHomePage(api, 'Focus', first.chips);
  assert.equal(calls.at(-1).params, 'F');
  await assert.rejects(fetchHomePage(api, 'Gone', first.chips), { code: 'FEED_FILTER' });
});

const lockupItem = (title, command) => ({ lockupViewModel: { metadata: { lockupMetadataViewModel: { title: { content: title } } },
  contentImage: { thumbnailViewModel: { image: { sources: [{ url: 'https://art.test/a', width: 60, height: 60 }] } } },
  rendererContext: { commandContext: { onTap: { innertubeCommand: command } } } } });
const speedDial = { musicGridCarouselShelfViewModel: { header: { sectionHeaderViewModel: { headline: { content: 'Speed dial' } } }, contents: [
  lockupItem('One song', watch('ccccccccccc')),
  lockupItem('One album', { browseEndpoint: { browseId: 'MPREalbum', browseEndpointContextSupportedConfigs: { browseEndpointContextMusicConfig: { pageType: 'MUSIC_PAGE_TYPE_ALBUM' } } } }),
  lockupItem('Nothing to open', {}) ] } };
const queue = { queueDatas: [{ content: { playlistPanelVideoRenderer: { videoId: 'ccccccccccc', lengthText: { runs: [{ text: '3:05' }] },
  longBylineText: { runs: [{ text: 'A Singer', navigationEndpoint: { browseEndpoint: { browseId: 'UCsinger' } } }, { text: ' • ' }, { text: 'Some Album' }] } } } }] };
const homeApi = (home, queued = async () => ({ success: true, data: queue })) => ({ actions: { execute: async (path, body) =>
  path === '/music/get_queue' ? queued(body) : { success: true, data: typeof home === 'function' ? home(body) : home } } });

test('the newer view model shelf is read beside the older shelves, with its artists named', async () => {
  const page = await fetchBrowsePage(homeApi(full([speedDial, shelf])), 'FEmusic_home');
  const mapped = sections(page);
  assert.deepEqual(mapped.map(item => item.title), ['Speed dial', 'Next page']);
  assert.deepEqual(mapped[0].items.map(item => [item.title, item.kind, item.artist, item.subtitle, item.durationMs]),
    [['One song', 'song', 'A Singer', 'A Singer', 185000], ['One album', 'album', '', 'Album', 0]]);
});
test('songs from the newer shelf still show when their artists cannot be fetched', async () => {
  const page = await fetchBrowsePage(homeApi(full([speedDial]), async () => { throw new Error('400'); }), 'FEmusic_home');
  assert.deepEqual(sections(page)[0].items[0], { ...sections(page)[0].items[0], title: 'One song', artist: '', subtitle: '' });
});
test('the Home fallback shows Speed dial with its artists', async () => {
  const home = await fetchHomePage(homeApi(full([speedDial, shelf])));
  const [dial] = sections(home.page);
  assert.equal(dial.title, 'Speed dial');
  assert.equal(dial.items[0].artist, 'A Singer');
});

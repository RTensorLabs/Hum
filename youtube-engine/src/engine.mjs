import { fetchBrowsePage, fetchBrowseContinuation, fetchHomePage } from './browse-pages.mjs';
import { advanceHomeCursor } from './feed-cursor.mjs';
import { Innertube, Player, Platform, Log, Constants, ClientType } from 'youtubei.js/web';
import { track, playlistResults, sections, safeError, largestArtwork, isMusic, audioVersion } from './mapping.mjs';
import { createLibraryActions, libraryMethods, searchSuggestions } from './library-actions.mjs';
import { evaluatePlayer } from './evaluator.mjs';
import { nativeTransport } from './transport.mjs';
import { readYtConfig, playerFailure } from './web-config.mjs';
import { sidAuthorization } from './music-auth.mjs';
import { proofBindings, delegatedAccount, contentBoundGvs as readsContentBinding } from './proof-bindings.mjs';
import { rankAudioFormats, describeFormat, playbackStages, ACCOUNT_CLIENTS, GUEST_CLIENTS } from './audio-formats.mjs';

Log.setLevel(Log.Level.NONE);
Platform.shim.server = true;
Platform.shim.eval = evaluatePlayer;
for (const method of ['log', 'info', 'debug', 'warn', 'error']) console[method] = () => {};
const native = globalThis.MusicNative;
const transportFetch = nativeTransport(native, 'musicHttpResult');
// What YouTube said about the last music browse: a saved session that comes back
// "loggedOut" means the feed is generic, not the account's own.
let lastMusicLoggedOut = null;
let desiredSuggestions = null;
const MUSIC_ORIGIN = 'https://music.youtube.com';
const MUSIC_PATHS = /^\/youtubei\/v1\/(browse|next|search|music\/get_search_suggestions|music\/get_queue|browse\/edit_playlist|playlist\/(create|delete|get_add_to_playlist)|like\/(like|dislike|removelike))$/;
/**
 * YouTube Music's own web client talks to music.youtube.com. Sending its requests to
 * www.youtube.com with a www-signed SAPISIDHASH can come back as a signed-out,
 * generic feed, so music requests go to the music origin, signed for that origin.
 */
const nativeFetch = async (input, init = {}) => {
  const req = input instanceof Request ? input : new Request(input, init);
  const url = new URL(req.url);
  const body = typeof init.body === 'string' ? init.body : null;
  let cancelKey;
  if (url.pathname.endsWith('/music/get_search_suggestions')) {
    let input; try { input = JSON.parse(body || '{}').input; } catch { /* handled by the provider parser */ }
    if (!desiredSuggestions || input !== desiredSuggestions.query) throw new DOMException('Stale suggestions', 'AbortError');
    cancelKey = 'suggestions:' + desiredSuggestions.id;
  }
  if (url.origin !== 'https://www.youtube.com' || !MUSIC_PATHS.test(url.pathname) || !body || !body.includes('"clientName":"WEB_REMIX"'))
    return transportFetch(input, { ...init, ...(cancelKey ? { cancelKey } : {}) });
  const headers = new Headers(init.headers || req.headers);
  headers.set('Origin', MUSIC_ORIGIN); headers.set('X-Origin', MUSIC_ORIGIN); headers.set('Referer', MUSIC_ORIGIN + '/');
  const cookie = savedSession()?.cookie;
  if (cookie && headers.has('Authorization')) {
    const auth = await sidAuthorization(cookie, MUSIC_ORIGIN);
    if (auth) headers.set('Authorization', auth);
  }
  url.host = 'music.youtube.com';
  const response = await transportFetch(url.toString(), { method: req.method, headers, body, signal: req.signal, ...(cancelKey ? { cancelKey } : {}) });
  if (url.pathname.endsWith('/browse') && response.ok) {
    try { const data = await response.clone().json(); const flag = data?.responseContext?.mainAppWebResponseContext?.loggedOut; if (typeof flag === 'boolean') lastMusicLoggedOut = flag; }
    catch { /* The provider parser reports unreadable bodies. */ }
  }
  return response;
};
let homeFilters = [], activeHomeFilter = null, homeChips = null;
let tubePromise, homeFeed, feedRequest = 0, playerPromise, playerScript = '', webConfigPromise, challengePromise, challengeExpires = 0, dataSyncId = '', accountProfilePromise;
let contentBoundGvs = { YTMUSIC: false, WEB: false };
// The last path confirmed by native playback, never a speculative/preloaded URL.
let preferredPath = null;
const proofs = new Map(); let proofSerial = 0;
function emit(type, data = {}) { native.event(type, JSON.stringify(data)); }
function failure(code, message, diagnostic = '') { return Object.assign(new Error(message), { code, diagnostic }); }
const memory = new Map();
const cache = { get: async k => memory.get(k), set: async (k, v) => { memory.set(k, v); }, remove: async k => { memory.delete(k); } };

globalThis.musicProofResult = (id, result) => {
  const pending = proofs.get(id); if (!pending) return;
  proofs.delete(id); clearTimeout(pending.timer);
  if (result.error || !result.playerToken || !result.streamToken) pending.reject(failure('VERIFICATION_REQUIRED', 'YouTube could not verify playback on this device. Retry or sign in to YouTube.', `runtime verification: ${result.error || 'no token'}`));
  else pending.resolve(result);
};
function attestationChallenge(api) {
  if (!challengePromise || Date.now() >= challengeExpires) challengePromise = api.actions.execute('/att/get', { engagementType: 'ENGAGEMENT_TYPE_UNBOUND', client: 'WEB' }).then(response => {
    const c = response.data?.bgChallenge;
    if (!c?.program || !c?.globalName) throw failure('VERIFICATION_REQUIRED', 'YouTube did not provide a playback verification challenge.', 'WEB att/get: missing challenge');
    challengeExpires = Date.now() + 240000;
    return { program: c.program, globalName: c.globalName, interpreterHash: c.interpreterHash,
      interpreterUrl: c.interpreterUrl, interpreterJavascript: c.interpreterJavascript };
  }).catch(error => { challengePromise = undefined; throw error; });
  return challengePromise;
}
async function playbackProof(api, videoId, client) {
  const bindings = proofBindings({ client, videoId, visitorData: api.session.context.client.visitorData,
    dataSyncId, authenticated: api.session.logged_in, contentBoundGvs: contentBoundGvs[client] });
  // Use the live WEB attestation endpoint. The old WAA /Create discovery endpoint
  // and WEB_REMIX att/get are not used. Only this challenge reaches the sandbox.
  const challenge = await attestationChallenge(api);

  return new Promise((resolve, reject) => {
    const id = String(++proofSerial);
    const timer = setTimeout(() => { proofs.delete(id); reject(failure('VERIFICATION_REQUIRED', 'YouTube playback verification timed out.', 'runtime verification: TIMEOUT')); }, 60000);
    proofs.set(id, { resolve, reject, timer });
    native.proof(id, JSON.stringify({ videoId, ...bindings, challenge }));
  });
}

function savedSession() {
  try { const value = JSON.parse(native.loadSession() || 'null'); return value?.kind === 'youtube-web' ? value : null; }
  catch { return null; }
}
async function bootstrap(url, clientName) {
  const response = await nativeFetch(url);
  if ([301, 302, 303, 307, 308].includes(response.status)) throw failure('WEB_SIGN_IN_REQUIRED', 'YouTube needs a browser step. Open Sign in to YouTube in Settings to continue.', `web session: browser redirect HTTP ${response.status}`);
  if (!response.ok) throw failure('BOOTSTRAP_HTTP', `YouTube could not open its web session (HTTP ${response.status}).`, `web session: HTTP ${response.status}`);
  const config = readYtConfig(await response.text());
  const declared = config.INNERTUBE_CONTEXT?.client?.clientName;
  if (declared && declared !== clientName) throw failure('BOOTSTRAP_CLIENT', 'YouTube opened a different web client. Open YouTube sign-in in Settings and retry.', 'web session: redirected client mismatch');
  return config;
}
async function accountProfile(api) {
  if (!api.session.logged_in) throw failure('AUTH_REQUIRED', 'Sign in to YouTube in Settings.');
  // Verify once per app-owned session. Initialisation and confirmation share it.
  if (!accountProfilePromise) accountProfilePromise = api.account.getInfo(true).then(accounts => {
    const selected = accounts.find(a => a.is_selected && !a.is_disabled) || (accounts.length === 1 && !accounts[0].is_disabled ? accounts[0] : null);
    const name = selected?.account_name?.toString();
    if (!name) throw failure('AUTH_REQUIRED', 'YouTube did not confirm this account. Finish sign-in and retry.', 'WEB account/accounts_list: no usable account');
    return { name };
  }).catch(error => { accountProfilePromise = undefined; throw error; });
  return accountProfilePromise;
}
async function tube() {
  if (!tubePromise) tubePromise = (async () => {
    const locale = JSON.parse(native.locale?.() || '{}');
    const saved = savedSession();
    const accountQuery = saved ? `?authuser=${saved.authUser || 0}` : '';
    // A captured sign-in page is already a real web bootstrap. Account confirmation
    // must not depend on refetching a homepage that can redirect or set cookies.
    const config = saved ? { VISITOR_DATA: saved.visitorData, INNERTUBE_CLIENT_VERSION: saved.clientVersion,
      PLAYER_JS_URL: saved.playerScript, EXPERIMENT_FLAGS: { html5_generate_content_po_token: saved.musicContentBoundGvs } }
      : await bootstrap('https://music.youtube.com/' + accountQuery, 'WEB_REMIX');
    const musicContext = config.INNERTUBE_CONTEXT;
    const visitorData = musicContext?.client?.visitorData || config.VISITOR_DATA || saved?.visitorData;
    if (!visitorData) throw failure('WEB_SESSION', 'YouTube did not return a web session. Open sign-in in Settings, or retry.', 'WEB_REMIX bootstrap: missing visitor data');
    const version = config.INNERTUBE_CLIENT_VERSION || musicContext?.client?.clientVersion || saved?.clientVersion;
    if (version) Constants.CLIENTS.YTMUSIC.VERSION = version;
    const webConfig = saved ? {} : await bootstrap('https://www.youtube.com/' + accountQuery, 'WEB').catch(() => ({}));
    dataSyncId = saved?.dataSyncId || config.DATASYNC_ID || '';
    contentBoundGvs = { YTMUSIC: readsContentBinding(config, 'YTMUSIC'), WEB: readsContentBinding(webConfig, 'WEB') };
    const webVersion = webConfig.INNERTUBE_CLIENT_VERSION || webConfig.INNERTUBE_CONTEXT?.client?.clientVersion;
    if (webVersion) Constants.CLIENTS.WEB.VERSION = webVersion;
    const rawScript = config.PLAYER_JS_URL || config.WEB_PLAYER_CONTEXT_CONFIGS?.WEB_PLAYER_CONTEXT_CONFIG_ID_MUSIC_PLAYER?.jsUrl || webConfig.PLAYER_JS_URL;
    if (rawScript) {
      const url = new URL(rawScript, 'https://www.youtube.com');
      if (url.origin === 'https://www.youtube.com' && /^\/s\/player\/[A-Za-z0-9_-]+\//.test(url.pathname)) playerScript = url.href;
    }
    const api = await Innertube.create({ fetch: nativeFetch, cache, cookie: saved?.cookie,
      visitor_data: visitorData, account_index: saved?.authUser || 0, on_behalf_of_user: delegatedAccount(dataSyncId, saved?.delegatedSessionId),
      client_type: ClientType.WEB, generate_session_locally: true, enable_session_cache: false,
      retrieve_player: false, retrieve_innertube_config: false,
      lang: locale.language || 'en', location: locale.country || 'US', user_agent: locale.userAgent, device_category: 'mobile' });
    // Reuse the actual web client's bootstrap context, instead of inventing an Android/TV profile.
    if (musicContext?.client) Object.assign(api.session.context.client, musicContext.client);
    else {
      api.session.context.client.osName = 'Android';
      api.session.context.client.osVersion = locale.androidVersion;
      api.session.context.client.platform = 'MOBILE';
      api.session.context.client.clientFormFactor = 'SMALL_FORM_FACTOR';
      const chromeVersion = locale.userAgent?.match(/Chrome\/([0-9.]+)/)?.[1];
      if (chromeVersion) api.session.context.client.browserVersion = chromeVersion;
    }
    api.session.context.client.visitorData = visitorData;
    // YouTube.js assumes WEB is the base context: its explicit WEB option does
    // not reset a MUSIC base context. Music calls select YTMUSIC themselves.
    api.session.context.client.clientName = Constants.CLIENTS.WEB.NAME;
    api.session.context.client.clientVersion = webVersion || Constants.CLIENTS.WEB.VERSION;
    api.session.context.client.userAgent = locale.userAgent;
    ensurePlayer(api).catch(() => {});
    // Warm what the first song needs while the user is still browsing.
    if (saved) attestationChallenge(api).catch(() => {});
    if (saved) {
      try { emit('connected', await accountProfile(api)); }
      catch (error) { emit('auth-error', safeError(error)); }
    }
    return api;
  })().catch(error => { tubePromise = undefined; throw error; });
  return tubePromise;
}

/** "re: Stacks" and "Intro: Persona" are songs, although a URL parser accepts them. */
const isLink = query => /^\s*[a-z][a-z0-9+.-]*:\/\//i.test(String(query));
async function search(api, query, type = 'song') {
  const url = isLink(query) ? (() => { try { return new URL(query.trim()); } catch { return null; } })() : null;
  if (url) {
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || !['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtu.be', 'www.youtube-nocookie.com'].includes(url.hostname)) throw failure('LINK', 'Choose a valid YouTube link.');
    const id = url.hostname.endsWith('youtu.be') ? url.pathname.slice(1) : url.searchParams.get('v') || (/^\/(shorts|embed|live)\//.test(url.pathname) ? url.pathname.split('/')[2] : null);
    if (id && /^[A-Za-z0-9_-]{11}$/.test(id)) {
      const info = await api.getBasicInfo(id, { client: 'YTMUSIC' });
      const b = info.basic_info;
      return [{ id: `yt:${id}`, title: b.title || 'YouTube recording', artist: b.author || b.channel?.name || 'Unknown artist', url: `https://www.youtube.com/watch?v=${id}`, artwork: largestArtwork(b.thumbnail), durationMs: (b.duration || 0) * 1000, source: 'YOUTUBE' }];
    }
    const list = url.searchParams.get('list');
    if (list && /^[A-Za-z0-9_-]{10,100}$/.test(list)) return (await api.music.getPlaylist(list)).contents?.map(track).filter(Boolean) || [];
    throw failure('LINK', 'Choose a YouTube video or playlist link.');
  }
  const result = await api.music.search(query, { type });
  return (result.contents || []).flatMap(s => s.contents || [s]).map(track).filter(Boolean);
}
/** Playlists matching the query. Optional: when YouTube refuses this search the songs still come back. */
async function searchPlaylists(api, query) {
  try { return playlistResults((await api.music.search(query, { type: 'playlist' })).contents); } catch { return []; }
}
async function prepareWebPlayback(api) {
  if (!savedSession()) return;
  if (!webConfigPromise) webConfigPromise = (async () => {
    const saved = savedSession();
    // Refresh WEB playback metadata separately; it cannot revoke a valid login.
    const config = await bootstrap('https://www.youtube.com/?authuser=' + (saved?.authUser || 0), 'WEB').catch(() => null);
    if (!config) return;
    const version = config.INNERTUBE_CLIENT_VERSION || config.INNERTUBE_CONTEXT?.client?.clientVersion;
    if (version) { Constants.CLIENTS.WEB.VERSION = version; api.session.context.client.clientVersion = version; }
    contentBoundGvs.WEB = readsContentBinding(config, 'WEB');
  })();
  return webConfigPromise;
}
async function ensurePlayer(api) {
  if (!playerPromise) playerPromise = Player.create(cache, async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    const target = playerScript && /\/s\/player\/[^/]+\/player_es6\.vflset\/.*\/base\.js/.test(url) ? playerScript : input;
    return nativeFetch(target, init);
  }, undefined, playerScript.match(/\/s\/player\/([^/]+)\//)?.[1]).catch(error => { playerPromise = undefined; throw error; });
  const player = await playerPromise;
  api.session.player = player;
  return player;
}
function normalizePlayerError(client, error) {
  if (error.info?.status) return playerFailure(client, { playability_status: error.info });
  return error;
}
/** Media requests must look like the client that asked for the stream. */
function mediaHeaders(api, client) {
  // visionOS streams are fetched like the app that asked for them: its own agent, no web origin.
  if (client === 'VISIONOS') return { 'User-Agent': Constants.CLIENTS.VISIONOS.USER_AGENT };
  if (client === 'VISIONOS_MUSIC') return { 'User-Agent': VISION_MUSIC.userAgent };
  return { 'User-Agent': api.session.context.client.userAgent, 'Origin': 'https://www.youtube.com', 'Referer': 'https://www.youtube.com/' };
}
async function streamFromInfo(api, id, client, info, tokens, requiredFormat, preference = {}) {
  if (info.playability_status?.status !== 'OK') throw playerFailure(client, info);
  if (info.basic_info?.is_live) throw failure('LIVE_UNSUPPORTED', 'Live recordings are not supported in this build.', `${client}: live stream`);
  const formats = (info.streaming_data?.adaptive_formats || []).filter(f => f.has_audio && !f.has_video && !f.is_drm && !f.drm_families?.length && (f.url || f.signature_cipher || f.cipher));
  if (!formats.length) {
    const sabr = !!info.streaming_data?.server_abr_streaming_url;
    throw failure(sabr ? 'SABR_UNSUPPORTED' : 'NO_AUDIO', sabr ? 'YouTube did not give Hum audio it can play for this song. Tap Retry to try again.' : 'YouTube did not provide an audio stream for this recording.', `${client}: ${sabr ? 'SABR_ONLY' : 'NO_AUDIO_FORMATS'}`);
  }
  const compatible = requiredFormat ? formats.filter(f => Number(f.itag) === requiredFormat.formatId) : formats;
  if (!compatible.length) throw failure(requiredFormat ? 'FORMAT_CHANGED' : 'FORMAT_UNAVAILABLE', 'YouTube changed the audio format. Tap Retry to restart this recording.', `${client}: incompatible audio format`);
  // A pinned itag (seek / URL refresh) is already the chosen rendition; it is not re-ranked.
  const ranked = requiredFormat ? compatible : rankAudioFormats(compatible, preference);
  if (!ranked.length) {
    const spatial = compatible.some(f => f.spatial_audio_type || Number(f.itag) === 338);
    const description = compatible.some(f => f.is_descriptive);
    throw failure('NO_AUDIO', spatial ? 'This recording only offers spatial (ambisonic) audio, which this build cannot play.'
      : description ? 'This recording only offers audio description, which is played only when requested.'
      : 'YouTube did not provide a playable audio stream for this recording.', `${client}: NO_USABLE_AUDIO${spatial ? ' ambisonic' : ''}${description ? ' description-only' : ''}`);
  }
  let lastError;
  // Best first by codec-aware quality (see audio-formats.mjs); a few runners-up stay as fallbacks.
  for (const format of ranked.slice(0, 4)) {
    try {
      const needsPlayer = format.signature_cipher || format.cipher || /[?&]n=/.test(format.url || '');
      if (needsPlayer) {
        const player = await ensurePlayer(api);
        if (!player.data?.exported?.includes('nsigFunction')) throw failure('PLAYER_SCRIPT', 'Could not read YouTube’s current player script. Check for an app update.', `${client}: signature function missing`);
      }
      const target = new URL(await format.decipher(api.session.player));
      if (target.protocol !== 'https:' || !target.hostname.endsWith('.googlevideo.com') || target.pathname !== '/videoplayback') throw failure('MEDIA_URL', 'YouTube returned an unsupported media address.');
      if (tokens) target.searchParams.set('pot', tokens.streamToken);
      if (info.cpn) target.searchParams.set('cpn', info.cpn);
      const headers = mediaHeaders(api, client);
      // Media3 validates the real request. A separate probe downloaded the same
      // bytes twice and added a CDN round trip before the user could hear anything.
      const contentLength = [format.content_length, target.searchParams.get('clen')].map(Number).find(n => Number.isSafeInteger(n) && n > 0) || 0;
      if (requiredFormat && (contentLength !== requiredFormat.contentLength || format.mime_type?.split(';')[0] !== requiredFormat.mimeType))
        throw failure('FORMAT_CHANGED', 'YouTube changed the audio format. Tap Retry to restart this recording.', `${client}: incompatible audio bytes`);
      emitMetadata(id, info);
      const { codec, bitrate, averageBitrate, sampleRate, channels, audioQuality } = describeFormat(format);
      return { url: target.href, contentLength, formatId: Number(format.itag), mimeType: format.mime_type?.split(';')[0] || null, headers,
        codec, bitrate, averageBitrate, sampleRate, channels, audioQuality };
    } catch (error) { lastError = error; }
  }
  throw lastError;
}
// Clients whose audio URLs YouTube serves without a BotGuard proof, as the maintained
// open-source YouTube players use them (checked November 2026):
// - NewPipe Extractor streams only from the visionOS app client (1.04, native agent,
//   a visitor fetched by that client); yt-dlp's no-JavaScript default is visionOS too.
// - Metrolist / innertubex benchmark visionOS 0.1 on the YouTube Music player endpoint,
//   and the embedded web player with the embed page's host flags.
// TV clients and Android VR are not used: TV playback is unreliable, and VR audio is
// refused by the media server after the first 1 MiB.
// They run as a separate signed-out session: these clients do not accept web cookies,
// and an account must never be presented under another client's name.
const pathId = (client, verified) => client + (verified ? ':proof' : '');
const PLAYBACK_PATHS = [...GUEST_CLIENTS, 'YTMUSIC', 'WEB', 'YTMUSIC:proof', 'WEB:proof'];
const guestClientType = client => client === 'VISIONOS_MUSIC' ? 'VISIONOS' : client;
const VISION = { version: '1.04', model: 'RealityDevice17,1', os: '26.6.0.23O770', agentOs: '26_6_0' };
Object.assign(Constants.CLIENTS.VISIONOS, { VERSION: VISION.version, DEVICE_MODEL: VISION.model, OS_NAME: 'visionOS', OS_VERSION: VISION.os,
  USER_AGENT: `com.google.visionos.youtube/${VISION.version}(${VISION.model}; U; CPU visionOS ${VISION.agentOs} like Mac OS X; US)` });
const VISION_MUSIC = { clientVersion: '0.1', deviceModel: 'RealityDevice14,1', osName: 'VISION_OS', osVersion: '1.3',
  userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15' };
let visionVisitor = null, visionVisitorPromise;
/** A visitor issued to the visionOS client itself; YouTube declines its player requests without one. */
async function visionVisitorData(api) {
  if (visionVisitor && Date.now() - visionVisitor.at < 1_800_000) return visionVisitor.value;
  if (visionVisitorPromise) return visionVisitorPromise;
  visionVisitorPromise = (async () => {
  const c = Constants.CLIENTS.VISIONOS, client = api.session.context.client;
  const response = await transportFetch('https://www.youtube.com/youtubei/v1/visitor_id?prettyPrint=false', { method: 'POST', headers: {
    [guestMarker]: '1', 'X-Music-User-Agent': c.USER_AGENT, 'Content-Type': 'application/json', 'X-Goog-Api-Format-Version': '2',
    'X-Youtube-Client-Name': Constants.CLIENT_NAME_IDS.VISIONOS, 'X-Youtube-Client-Version': c.VERSION },
  body: JSON.stringify({ context: { client: { clientName: c.NAME, clientVersion: c.VERSION, clientScreen: 'WATCH', platform: 'MOBILE', deviceMake: 'Apple',
    deviceModel: c.DEVICE_MODEL, osName: c.OS_NAME, osVersion: c.OS_VERSION, hl: client.hl || 'en', gl: client.gl || 'US', utcOffsetMinutes: 0 } } }) });
  const value = response.ok ? (await response.json().catch(() => null))?.responseContext?.visitorData : null;
  if (!value) throw failure('PROVIDER_ERROR', 'YouTube did not open the visionOS client.', `VISIONOS: visitor HTTP ${response.status}`);
  visionVisitor = { value, at: Date.now() };
  return value;
  })().finally(() => { visionVisitorPromise = undefined; });
  return visionVisitorPromise;
}
const guestMarker = 'X-Music-Anonymous';
const EMBED_REFERER = 'https://www.reddit.com/';
// Per-recording embed context: encryptedHostFlags are only honoured together with the
// visitor that fetched the embed page.
const embedContexts = new Map();
async function embedContext(api, id) {
  const cached = embedContexts.get(id);
  if (cached && Date.now() - cached.at < 600_000) return cached;
  const response = await transportFetch(`https://www.youtube.com/embed/${id}?html5=1`, { headers: {
    [guestMarker]: '1', 'X-Music-User-Agent': api.session.context.client.userAgent, 'Referer': EMBED_REFERER, 'Accept-Language': `${api.session.context.client.hl || 'en'};q=0.9` } });
  if (!response.ok) throw failure('PROVIDER_ERROR', 'YouTube did not open the embedded player.', `WEB_EMBEDDED_PLAYER: embed page HTTP ${response.status}`);
  const html = await response.text();
  const flags = html.match(/"encryptedHostFlags"\s*:\s*"([^"]+)"/)?.[1];
  const visitor = html.match(/"VISITOR_DATA"\s*:\s*"([^"]+)"/)?.[1];
  if (!flags || !visitor) throw failure('PROVIDER_ERROR', 'YouTube did not open the embedded player.', 'WEB_EMBEDDED_PLAYER: no embed host flags');
  const context = { flags, visitor, at: Date.now() };
  embedContexts.set(id, context);
  if (embedContexts.size > 32) embedContexts.delete(embedContexts.keys().next().value);
  return context;
}
/** Shapes a guest player request the way the named client's own app sends it. */
function guestRequest(input, init, headers, profile) {
  const url = new URL(String(input instanceof Request ? input.url : input));
  if (url.pathname !== '/youtubei/v1/player' || typeof init.body !== 'string') return { url: url.toString(), body: init.body };
  let body; try { body = JSON.parse(init.body); } catch { return { url: url.toString(), body: init.body }; }
  const client = body.context?.client || {};
  if (client.clientName === 'VISIONOS') {
    const variant = { music: profile === 'VISIONOS_MUSIC', visitor: profile === 'VISIONOS' ? visionVisitor?.value : null };
    // The visionOS app sends no signature timestamp.
    if (body.playbackContext?.contentPlaybackContext) delete body.playbackContext.contentPlaybackContext.signatureTimestamp;
    if (variant?.music) {
      // Metrolist's profile: the 0.1 app on YouTube Music's player endpoint.
      Object.assign(client, { clientVersion: VISION_MUSIC.clientVersion, deviceModel: VISION_MUSIC.deviceModel, osName: VISION_MUSIC.osName, osVersion: VISION_MUSIC.osVersion, userAgent: VISION_MUSIC.userAgent });
      url.host = 'music.youtube.com';
      headers.set('Origin', 'https://music.youtube.com'); headers.set('X-Origin', 'https://music.youtube.com'); headers.set('Referer', 'https://music.youtube.com/');
      headers.set('X-Youtube-Client-Version', VISION_MUSIC.clientVersion); headers.set('X-Music-User-Agent', VISION_MUSIC.userAgent);
    } else {
      // NewPipe's profile: the current app, its native agent and its own visitor, no web origin.
      for (const name of ['Origin', 'X-Origin', 'Referer']) headers.delete(name);
      headers.set('X-Goog-Api-Format-Version', '2'); headers.set('X-Music-User-Agent', Constants.CLIENTS.VISIONOS.USER_AGENT);
    }
    if (variant?.visitor) { client.visitorData = variant.visitor; headers.set('X-Goog-Visitor-Id', variant.visitor); }
  } else if (client.clientName === Constants.CLIENTS.WEB_EMBEDDED.NAME) {
    const embed = embedContexts.get(body.videoId);
    if (embed) {
      client.visitorData = embed.visitor; headers.set('X-Goog-Visitor-Id', embed.visitor);
      body.playbackContext = body.playbackContext || {};
      body.playbackContext.contentPlaybackContext = { ...body.playbackContext.contentPlaybackContext, encryptedHostFlags: embed.flags };
    }
    body.context.thirdParty = { embedUrl: EMBED_REFERER };
    headers.set('Referer', EMBED_REFERER);
  }
  return { url: url.toString(), body: JSON.stringify(body) };
}
const guestPromises = new Map();
function guestTube(api, profile) {
  if (!guestPromises.has(profile)) guestPromises.set(profile, (async () => {
    const guestFetch = (input, init = {}) => {
      const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
      for (const name of ['Authorization', 'X-Goog-Authuser', 'X-Goog-PageId', 'Cookie']) headers.delete(name);
      headers.set(guestMarker, '1');
      const request = guestRequest(input, init, headers, profile);
      return transportFetch(request.url, { ...init, method: init.method || (input instanceof Request ? input.method : 'GET'), body: request.body, headers });
    };
    const guest = await Innertube.create({ fetch: guestFetch, cache: { get: async () => undefined, set: async () => {}, remove: async () => {} },
      visitor_data: api.session.context.client.visitorData, client_type: ClientType.WEB, generate_session_locally: true,
      retrieve_player: false, retrieve_innertube_config: false, lang: api.session.context.client.hl, location: api.session.context.client.gl });
    guest.session.context.client.userAgent = api.session.context.client.userAgent;
    return guest;
  })().catch(error => { guestPromises.delete(profile); throw error; }));
  return guestPromises.get(profile);
}
const restrictedReason = /private|copyright|not available in your country|age.restrict|premium members|members.only/i;
async function resolve(api, id, forceProof = false, rejectedPaths = [], requiredFormat = null, preference = {}) {
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) throw failure('LINK', 'Choose a valid YouTube recording.');
  const rejected = new Set(rejectedPaths);
  if (preferredPath && rejected.has(pathId(preferredPath.client, preferredPath.verified))) preferredPath = null;
  if (PLAYBACK_PATHS.every(path => rejected.has(path))) throw failure('MEDIA_REJECTED', 'YouTube rejected every available audio path. Tap Retry to try again.', 'media: all playback paths rejected');
  // Web-client errors explain the failure; proof-free client errors only add diagnostics
  // (an embed-only refusal must not hide the real reason a recording is unavailable).
  const errors = [], guestErrors = []; let tokens;
  const record = (client, error) => { const e = normalizePlayerError(client, error); (GUEST_CLIENTS.includes(client) ? guestErrors : errors).push(e); };
  const attempt = async (client, verified) => {
    if (GUEST_CLIENTS.includes(client)) {
      const guest = await guestTube(api, client);
      if (client === 'WEB_EMBEDDED') { await embedContext(api, id); await ensurePlayer(api).catch(() => {}); }
      if (client === 'VISIONOS') await visionVisitorData(api);
      if (api.session.player) guest.session.player = api.session.player;
      const info = await guest.getBasicInfo(id, { client: guestClientType(client) });
      const stream = await streamFromInfo(guest, id, client, info, undefined, requiredFormat, preference);
      return { ...stream, playbackPath: pathId(client, false) };
    }
    await ensurePlayer(api).catch(() => {});
    if (client === 'WEB') await prepareWebPlayback(api);
    tokens = verified ? await playbackProof(api, id, client) : undefined;
    const info = await api.getBasicInfo(id, { client, ...(tokens ? { po_token: tokens.playerToken } : {}) });
    const stream = await streamFromInfo(api, id, client, info, tokens, requiredFormat, preference);
    return { ...stream, playbackPath: pathId(client, verified) };
  };
  const tryAll = async paths => {
    for (const [client, verified] of paths) {
      if (rejected.has(pathId(client, verified))) continue;
      try { return { stream: await attempt(client, verified) }; }
      catch (error) { record(client, error); }
    }
    return null;
  };
  const signedIn = !!api.session.logged_in;
  // An expired account session reports AUTH_REQUIRED; that only ends the search once the
  // signed-out guest routes (which do not need the account) have also been tried.
  const hopeless = guestsTried => errors.some(e => (guestsTried && e.code === 'AUTH_REQUIRED') || e.code === 'LIVE_UNSUPPORTED' || restrictedReason.test(e.message));
  // Signed in, the account's routes are preferred over a remembered guest route.
  const preferred = signedIn && preferredPath && GUEST_CLIENTS.includes(preferredPath.client) ? null : preferredPath;
  // A forced retry follows a media rejection: skip the path that produced the rejected URL.
  const skip = (client, verified) => rejected.has(pathId(client, verified)) || (preferred && preferred.client === client && preferred.verified === verified);
  if (preferred && !forceProof) {
    try { return await attempt(preferred.client, preferred.verified); }
    catch (error) { preferredPath = null; record(preferred.client, error); /* Fall back to the remaining paths. */ }
  }
  // Signed out: proof-free guest clients first, since web-client audio URLs are often refused
  // at the media server without a proof (a 403 after resolution, then a forced retry).
  // Signed in: the account's routes first, then the guests as fallback; the slow attested
  // path follows the plain account routes only when YouTube asked for it.
  const stages = playbackStages({ signedIn, forceProof, skip });
  let guestsTried = false;
  for (const stage of stages) {
    if (errors.length && hopeless(guestsTried)) break;
    // Attestation only helps when YouTube asked for it, withheld audio from the plain request
    // (WEB now answers SABR-only as a rule), or its media server refused a plain request's audio.
    if (!forceProof && stage[0]?.[1] && errors.length && !ACCOUNT_CLIENTS.some(client => rejected.has(client)) &&
      !errors.some(e => ['VERIFICATION_REQUIRED', 'NO_AUDIO', 'SABR_UNSUPPORTED', 'FORMAT_UNAVAILABLE', 'FORMAT_CHANGED'].includes(e.code))) continue;
    if (stage.some(([client]) => GUEST_CLIENTS.includes(client))) guestsTried = true;
    const found = await tryAll(stage);
    if (found) return found.stream;
  }
  const pick = list => list.find(e => e.code === 'AUTH_REQUIRED') || list.find(e => e.code?.startsWith('MEDIA_HTTP')) || list.find(e => e.code === 'PLAYER_REJECTED') || list.find(e => e.code === 'SABR_UNSUPPORTED') || list.at(-1);
  // SABR-only is how WEB answers most songs. When the media server had already refused other routes,
  // that refusal is why playback failed, not the format of the one answer left.
  const refused = PLAYBACK_PATHS.filter(path => rejected.has(path));
  const useful = refused.length ? pick(errors.filter(e => e.code !== 'SABR_UNSUPPORTED')) || failure('MEDIA_REJECTED', 'YouTube refused the audio for this song. Tap Retry to try again.')
    : pick(errors) || pick(guestErrors);
  const result = safeError(useful);
  // Diagnostics are capped at 200 characters: keep the web reasons, only the guest status,
  // and name clients that failed the same way once ("YTMUSIC, WEB: LOGIN_REQUIRED. …").
  const reasons = new Map();
  for (const text of [...errors.map(e => safeError(e).diagnostic || safeError(e).code), ...guestErrors.map(e => (safeError(e).diagnostic || safeError(e).code).split('. ')[0])]) {
    const [, client, rest] = text.match(/^([A-Z0-9_]+): (.*)$/s) || [, '', text];
    reasons.set(rest, [...(reasons.get(rest) || []), client].filter(Boolean));
  }
  const details = [...reasons].map(([rest, clients]) => clients.length ? `${[...new Set(clients)].join(', ')}: ${rest}` : rest);
  if (refused.length) details.unshift(`media refused: ${refused.join(', ')}`);
  throw failure(result.code, result.message, details.join(' | ').slice(0, 800));
}

function emitMetadata(id, info) {
  const b = info.basic_info || {};
  if (b.id !== id) throw failure('VIDEO_MISMATCH', 'YouTube returned a different recording. Retry this recording.', 'player: recording identity mismatch');
  const metadata = { videoId: id, title: b.title || '', artist: b.author || b.channel?.name || '',
    artwork: largestArtwork(b.thumbnail), durationMs: (b.duration || 0) * 1000 };
  if (metadata.title || metadata.artist) emit('metadata', metadata);
  return metadata;
}
const playbackReports = new Map();
const resolving = new Map();
function sharedResolve(api, id, forceProof, rejectedPaths, requiredFormat, preference = {}) {
  const key = JSON.stringify([id, forceProof, rejectedPaths, requiredFormat, preference]);
  if (!resolving.has(key)) resolving.set(key, resolve(api, id, forceProof, rejectedPaths, requiredFormat, preference).finally(() => resolving.delete(key)));
  return resolving.get(key);
}
const libraryActions = createLibraryActions();
const homeCursors = new Set();
const browsePages = new Map();
const playlistPages = new Map();
const PLAYLISTS_KEPT = 12;
globalThis.musicCancelSuggestions = id => {
  if (desiredSuggestions?.id === id) desiredSuggestions = null;
  transportFetch.cancel('suggestions:' + id);
};
globalThis.musicCall = async (id, method, args) => {
  if (method === 'suggestions') {
    if (desiredSuggestions) transportFetch.cancel('suggestions:' + desiredSuggestions.id);
    desiredSuggestions = { id, query: String(args.query || '').trim().slice(0, 400) };
  }
  try {
    const api = await tube(); let result;
    if (libraryMethods.has(method)) {
      native.result(id, JSON.stringify(await libraryActions(api, method, args))); return;
    }
    switch (method) {
      case 'suggestions':
        if (desiredSuggestions?.id !== id) throw new DOMException('Stale suggestions', 'AbortError');
        result = await searchSuggestions(api, args.query); break;
      case 'search': {
        const asLink = isLink(args.query);
        const [tracks, playlists] = await Promise.all([search(api, args.query), asLink ? [] : searchPlaylists(api, args.query)]);
        result = { tracks, playlists }; break;
      }
      case 'search-videos': result = { tracks: await search(api, String(args.query), 'video') }; break;
      case 'resolve': {
        const rejected = Array.isArray(args.rejectedPaths) ? [...new Set(args.rejectedPaths.filter(p => PLAYBACK_PATHS.includes(p)))].sort() : [];
        const required = args.requiredFormat || null;
        result = await sharedResolve(api, args.videoId, !!args.forceProof, rejected, required,
          // The original audio, unless the listener chose a language or asked for audio description.
          { language: typeof args.audioLanguage === 'string' ? args.audioLanguage.slice(0, 16) : null, audioDescription: args.audioDescription === true }); break;
      }
      case 'confirm-playback': {
        if (!/^[A-Za-z0-9_-]{11}$/.test(args.videoId) || !PLAYBACK_PATHS.includes(args.playbackPath)) throw failure('OPERATION', 'Invalid playback confirmation.');
        const [client, proof] = args.playbackPath.split(':'); preferredPath = {client, verified: proof === 'proof'};
        result = {}; break;
      }
      case 'metadata': {
        if (!/^[A-Za-z0-9_-]{11}$/.test(args.videoId)) throw failure('LINK', 'Choose a valid YouTube recording.');
        const info = await api.getBasicInfo(args.videoId, { client: 'YTMUSIC' });
        result = emitMetadata(args.videoId, info); break;
      }
      case 'report-playback': {
        // YouTube Music's "Listen again" and history are the account's server-side watch history. A client adds
        // a song to it by reporting playback, the way the web player does, so a song played here appears there.
        if (!/^[A-Za-z0-9_-]{11}$/.test(args.videoId)) throw failure('LINK', 'Choose a valid YouTube recording.');
        if (!api.session.logged_in) { result = { reported: false }; break; }
        let entry = playbackReports.get(args.videoId);
        if (!entry) {
          // YouTube's web /player answers "Video unavailable", without the tracking URLs, unless the request
          // carries the player's signature timestamp, so the player is loaded first.
          await ensurePlayer(api);
          const info = await api.getBasicInfo(args.videoId, { client: 'YTMUSIC' });
          if (info.playability_status?.status !== 'OK')
            throw failure('HISTORY', 'YouTube Music did not accept this play for history.', String(info.playability_status?.status || '') + ' ' + String(info.playability_status?.reason || ''));
          entry = { info, started: false };
          playbackReports.set(args.videoId, entry);
          if (playbackReports.size > 8) playbackReports.delete(playbackReports.keys().next().value);
        }
        const version = Constants.CLIENTS.YTMUSIC.VERSION;
        if (!entry.started) { await entry.info.addToWatchHistory('WEB_REMIX', version, 'https://music.'); entry.started = true; }
        const seconds = Number(args.seconds);
        if (Number.isFinite(seconds) && seconds > 0) await entry.info.updateWatchTime(seconds, 'WEB_REMIX', version, 'https://music.');
        result = { reported: true }; break;
      }
      case 'verify-session': result = await accountProfile(api); break;
      case 'home': {
        if (args.more && !homeFeed?.has_continuation) {
          result = { sections: [], hasMore: false, filters: homeFilters, selectedFilter: activeHomeFilter }; break;
        }
        const request = ++feedRequest;
        let page, filters = homeFilters, selected = activeHomeFilter;
        if (args.more && homeFeed?.has_continuation) page = await fetchBrowseContinuation(api, homeFeed);
        else {
          selected = args.filter || null;
          try {
            page = await api.music.getHomeFeed(); filters = page.filters || []; homeChips = null;
            if (selected) {
              if (!filters.includes(selected)) throw failure('FEED_FILTER', 'This YouTube Music category is no longer available. Choose All to load the current categories.');
              page = await page.applyFilter(selected);
            }
          } catch (error) {
            // YouTube.js rejects the whole Home when YouTube adds a shelf it cannot parse yet; read the page directly.
            if (error?.code === 'FEED_FILTER' || error?.constructor?.name !== 'ParsingError' && !/Expected node|ParsingError/.test(String(error?.message))) throw error;
            const home = await fetchHomePage(api, selected, selected ? homeChips : null);
            page = home.page; homeChips = home.chips; filters = home.chips.map(chip => chip.title);
          }
        }
        if (request === feedRequest) { advanceHomeCursor(homeCursors, page, !!args.more); homeFeed = page; homeFilters = filters; activeHomeFilter = selected; }
        const signedIn = !!api.session.logged_in;
        result = { sections: sections(page), hasMore: !!page.has_continuation, signedIn, filters, selectedFilter: selected,
          personalized: signedIn && lastMusicLoggedOut !== true }; break;
      }
      case 'radio': {
        if (!/^[A-Za-z0-9_-]{11}$/.test(args.videoId)) throw failure('LINK', 'Choose a valid YouTube recording.');
        const panel = await api.music.getUpNext(args.videoId, true);
        const seen = new Set([args.videoId]);
        result = { tracks: (panel?.contents || []).map(audioVersion).filter(isMusic).map(track).filter(t => t && !seen.has(t.id.slice(3)) && seen.add(t.id.slice(3))).slice(0, 50) }; break;
      }
      case 'explore': {
        const page = await fetchBrowsePage(api, 'FEmusic_explore');
        const entries = sections(page);
        if (!entries.length) throw failure('EXPLORE_EMPTY', 'YouTube Music returned no Explore items. Pull down to retry or reconnect your account.');
        result = { sections: entries, hasMore: false }; break;
      }
      case 'browse': {
        const key = String(args.id) + ':' + String(args.params || '');
        const previous = browsePages.get(key);
        if (args.more && !previous) throw failure('BROWSE_CURSOR', 'Reopen this category before loading more.');
        const page = args.more ? await fetchBrowseContinuation(api, previous.page) : await fetchBrowsePage(api, args.id, args.params || '');
        const cursors = args.more ? previous.cursors : new Set();
        advanceHomeCursor(cursors, page, !!args.more);
        browsePages.delete(key); browsePages.set(key, { page, cursors });
        if (browsePages.size > 12) browsePages.delete(browsePages.keys().next().value);
        result = { sections: sections(page), hasMore: !!page.has_continuation }; break;
      }
      case 'related': {
        // YouTube Music's "Related" tab for a song: similar songs, artists and playlists.
        if (!/^[A-Za-z0-9_-]{11}$/.test(args.videoId)) throw failure('LINK', 'Choose a valid YouTube recording.');
        const page = await api.music.getRelated(args.videoId);
        result = { sections: sections({ sections: page?.contents || [] }), hasMore: false }; break;
      }
      case 'collection': {
        if (args.kind === 'album') { result = { tracks: ((await api.music.getAlbum(args.id)).contents || []).map(track).filter(Boolean), hasMore: false }; break; }
        // YouTube Music sends a playlist about 100 songs at a time. A page asked for again, because its
        // answer came too late, is the same page and not the one after it.
        const key = String(args.id), number = Number(args.page) || 0, previous = playlistPages.get(key);
        if (number > 0 && number === previous?.number) { result = previous.result; break; }
        if (number > 0 && number !== previous?.number + 1) throw failure('PLAYLIST_CURSOR', 'Reopen the playlist before loading more.');
        if (number > 0 && !previous.page.has_continuation) { result = { tracks: [], hasMore: false }; break; }
        const page = number > 0 ? await previous.page.getContinuation() : await api.music.getPlaylist(key);
        const tracks = (page.contents || []).map(track).filter(Boolean);
        result = { tracks, hasMore: !!page.has_continuation && tracks.length > 0 };
        playlistPages.delete(key); playlistPages.set(key, { number, page, result });
        if (playlistPages.size > PLAYLISTS_KEPT) playlistPages.delete(playlistPages.keys().next().value);
        break;
      }
      default: throw failure('OPERATION', 'Unsupported YouTube operation.');
    }
    native.result(id, JSON.stringify(result));
  } catch (error) { native.result(id, JSON.stringify({ error: safeError(error) })); }
};
emit('ready');

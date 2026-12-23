package labs.rtensor.music.playback

import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import labs.rtensor.music.data.Source
import labs.rtensor.music.data.Track
import org.json.JSONObject

/** Keeps the player's queue going: first what is left of a long list, then provider recommendations. It works on the
 * background player, so it goes on when the app is closed. History is not a candidate pool, and a new selection
 * invalidates any older in-flight request. */
@UnstableApi
internal class RadioQueue(
    private val player: Player,
    private val scope: CoroutineScope,
    private val enabled: () -> Boolean,
    private val fetch: suspend (Track, Collection<String>) -> List<Track>,
    /** The songs as the player takes them, without those that may no longer play. */
    private val mediaItems: (List<Track>) -> List<MediaItem>,
    private val status: (loading: Boolean, error: String?) -> Unit,
    private val providerLabel: () -> String = { "YouTube Music" },
) {
    private var job: Job? = null
    private var generation = 0L
    private var fetchingSeed: String? = null
    private val tried = mutableSetOf<String>()
    /** What is left of a list longer than the queue; it plays on before any recommendation. */
    private val following = ArrayDeque<Track>()

    /** That list's songs in the queue. A queue without any of them is another one, started from the car for example. */
    private val members = mutableSetOf<String>()
    /** The app's songs reach the player a moment after it says so; until then the old queue is left alone. */
    private var awaited = false

    /** The app is about to play [queue]; [rest] is what did not fit in it. */
    fun expect(queue: List<MediaItem>, rest: List<Track>) {
        reset()
        following.clear(); following.addAll(rest)
        members.clear(); members.addAll(queue.map(::key)); awaited = members.isNotEmpty()
    }

    fun reset() {
        generation++
        job?.cancel(); job = null; tried.clear(); fetchingSeed = null
        status(false, null)
    }

    fun retry() {
        if (job?.isActive == true) return
        track(player.currentMediaItem)?.let { tried.remove(it.libraryKey()) }
        request(force = true)
    }

    /** Keep current playback and user-queued items; replace only our future radio tail. */
    fun changeProvider() {
        reset()
        for (index in player.mediaItemCount - 1 downTo player.currentMediaItemIndex + 1) {
            if (player.getMediaItemAt(index).mediaMetadata.extras?.getString(GENERATED) != null) player.removeMediaItem(index)
        }
        request()
    }

    /** A manually selected next song must seed its own radio, rather than inherit the old song's tail. */
    fun followCurrent() {
        // Repeating the whole queue keeps it as it is: wrapping round must not drop or add songs.
        if (player.repeatMode == Player.REPEAT_MODE_ALL) return
        val current = player.currentMediaItem
        val seed = track(current)
        if (seed != null && current?.mediaMetadata?.extras?.getString(GENERATED) == null) {
            val stale = (fetchingSeed != null && fetchingSeed != seed.libraryKey()) || (player.currentMediaItemIndex + 1 until player.mediaItemCount).any {
                val extras = player.getMediaItemAt(it).mediaMetadata.extras
                extras?.getString(GENERATED) != null && extras.getString(SEED) != seed.libraryKey()
            }
            if (stale) {
                reset()
                for (i in player.mediaItemCount - 1 downTo player.currentMediaItemIndex + 1)
                    if (player.getMediaItemAt(i).mediaMetadata.extras?.getString(GENERATED) != null) player.removeMediaItem(i)
                request(force = true)
                return
            }
        }
        request()
    }

    /** Whether the list still has songs, here or to come; false when it is over. */
    private fun continueList(): Boolean {
        if (player.repeatMode == Player.REPEAT_MODE_ALL || player.currentMediaItemIndex < player.mediaItemCount - NEARLY_OVER) return true
        val played = player.currentMediaItemIndex - KEPT_BEFORE
        if (played > 0) player.removeMediaItems(0, played)
        val next = mutableListOf<MediaItem>()
        while (following.isNotEmpty()) {
            val room = LIMIT - player.mediaItemCount - next.size
            if (room <= 0) break
            next += mediaItems(List(minOf(room, following.size)) { following.removeFirst() })
        }
        members += next.map(::key)
        player.addMediaItems(next)
        return next.isNotEmpty() || following.isNotEmpty()
    }

    fun request(force: Boolean = false) {
        if (awaited || following.isNotEmpty()) {
            val here = (0 until player.mediaItemCount).any { key(player.getMediaItemAt(it)) in members }
            if (here) awaited = false else if (awaited) return else following.clear()
        }
        if (following.isNotEmpty() && continueList()) return
        if (enabled() && player.mediaItemCount >= LIMIT && (force || player.currentMediaItemIndex >= player.mediaItemCount - 2)) SongQueueActions.makeRoom(player)
        if (!enabled() || job?.isActive == true || player.mediaItemCount == 0 || player.mediaItemCount >= LIMIT) return
        if (!force && player.currentMediaItemIndex < player.mediaItemCount - 2) return
        val seed = track(player.currentMediaItem)?.takeIf { it.source == Source.YOUTUBE } ?: return
        val key = seed.libraryKey()
        if (!tried.add(key)) return
        val version = generation
        fetchingSeed = key
        val next = scope.launch(start = CoroutineStart.LAZY) {
            status(true, null)
            try {
                val exclude = (0 until player.mediaItemCount).map { player.getMediaItemAt(it).mediaId }
                val candidates = fetch(seed, exclude)
                ensureActive()
                if (version != generation) return@launch
                if (!enabled() || player.mediaItemCount == 0 || player.mediaItemCount >= LIMIT) {
                    tried.remove(key); status(false, null)
                    return@launch
                }
                // Re-read after the request: the user may have queued another song meanwhile.
                val queued = (0 until player.mediaItemCount).mapNotNull { track(player.getMediaItemAt(it))?.libraryKey() }.toSet()
                val added = candidates.asSequence().filter { it.source == Source.YOUTUBE }
                    .filter { it.libraryKey() != key && it.libraryKey() !in queued }
                    .distinctBy { it.libraryKey() }.take((LIMIT - player.mediaItemCount).coerceAtLeast(0)).toList()
                if (added.isEmpty()) {
                    tried.remove(key)
                    status(false, "${providerLabel()} has no more recommendations for this song.")
                } else {
                    // A slow answer can arrive after the last song finished. Media3 stays ended when
                    // songs are appended then, so continue with the first recommendation ourselves.
                    val finished = player.playbackState == Player.STATE_ENDED && player.currentMediaItemIndex == player.mediaItemCount - 1
                    val firstAdded = player.mediaItemCount
                    player.addMediaItems(mediaItems(added).map { item ->
                        val extras = android.os.Bundle(item.mediaMetadata.extras ?: android.os.Bundle()).apply { putString(GENERATED, providerLabel()); putString(SEED, key) }
                        item.buildUpon().setMediaMetadata(item.mediaMetadata.buildUpon().setExtras(extras).build()).build()
                    })
                    if (finished && player.playWhenReady) player.seekToDefaultPosition(firstAdded)
                    status(false, null)
                }
            } catch (e: CancellationException) {
                if (version == generation) { tried.remove(key); status(false, null) }
                throw e
            } catch (_: Exception) {
                if (version == generation) {
                    tried.remove(key)
                    status(false, "Couldn’t load ${providerLabel()} recommendations. Check the account or connection and retry.")
                }
            } finally { if (version == generation) fetchingSeed = null }
        }
        job = next
        next.start()
    }

    /** One entry of the queue: the same song queued again is another one. */
    private fun key(item: MediaItem) = item.localConfiguration?.customCacheKey ?: item.mediaId

    private fun track(item: MediaItem?): Track? = runCatching {
        item?.mediaMetadata?.extras?.getString("catalogue_track")?.let { Track.fromJson(JSONObject(it)) }
    }.getOrNull()

    private companion object { const val LIMIT = 100; const val NEARLY_OVER = 5; const val KEPT_BEFORE = 10; const val GENERATED = "music_radio_provider"; const val SEED = "music_radio_seed" }
}

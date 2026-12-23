package labs.rtensor.music.spotify

import android.content.Context
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.sync.withPermit
import labs.rtensor.music.data.Source
import labs.rtensor.music.data.Track
import org.json.JSONObject

internal class SpotifyTrackMatcher(context: Context, private val search: suspend (String) -> List<Track>,
    private val now: () -> Long = System::currentTimeMillis,
    /** Some songs are on YouTube only as the artist's own video. */
    private val videos: suspend (String) -> List<Track> = { emptyList() }) {
    private val prefs = context.getSharedPreferences("spotify_recording_matches_v1", Context.MODE_PRIVATE)
    private val slots = Semaphore(3)
    private val locks = Array(16) { Mutex() }
    /** Videos YouTube refused to play, by song, until the app restarts. */
    private val refused = java.util.concurrent.ConcurrentHashMap<String, Set<String>>()
    suspend fun match(item: SpotifyItem): Track? = locks[(item.id.hashCode() and Int.MAX_VALUE) % locks.size].withLock {
        val unwanted = refused[item.id].orEmpty()
        val cached = runCatching { JSONObject(prefs.getString(item.id, null) ?: return@runCatching null) }.getOrNull()
        val before = cached?.let { runCatching { Track.fromJson(it.getJSONObject("track")) }.getOrNull() }
        if (cached != null && now() - cached.optLong("time") in 0..TTL && before != null && before.source == Source.YOUTUBE && before.id !in unwanted &&
            SpotifyRecordingMatch.best(item, listOf(before)) != null) return@withLock before.copy(spotifyId = item.id)
        slots.withPermit {
            val (match, complete) = find(item, unwanted)
            val found = match?.copy(spotifyId = item.id)
            if (found != null && complete) {
                // Cache catalogue matches, never expiring media URLs or account credentials.
                if (prefs.all.size >= 256 && !prefs.contains(item.id)) {
                    prefs.all.entries.minByOrNull { runCatching { JSONObject(it.value as String).optLong("time") }.getOrDefault(0L) }
                        ?.let { prefs.edit().remove(it.key).apply() }
                }
                prefs.edit().putString(item.id, JSONObject().put("time", now()).put("track", found.json()).toString()).apply()
            }
            found
        }
    }
    /** Searches until a recording leaves no doubt; a doubtful one is only played when no search finds better. The answer is
     *  incomplete, and not worth keeping, when a search failed before the doubt was gone. */
    private suspend fun find(item: SpotifyItem, unwanted: Set<String>): Pair<Track?, Boolean> {
        val full = "${item.title} ${item.artist}".trim(); val plain = SpotifyRecordingMatch.plainQuery(item)
        val searches = listOfNotNull<suspend () -> List<Track>>({ search(full) }, if (plain == full) null else ({ search(plain) }), { videos(plain) })
        val seen = mutableListOf<Track>(); var closest: SpotifyRecordingMatch.Match? = null
        for (next in searches) {
            val results = try { next() } catch (e: CancellationException) { throw e } catch (e: Exception) { if (closest == null) throw e else return closest.track to false }
            seen += results.filter { it.source == Source.YOUTUBE && it.id !in unwanted }
            closest = SpotifyRecordingMatch.closest(item, seen)
            if (closest?.sure == true) break
        }
        return closest?.track to true
    }
    /** YouTube would not play [match]. Returns whether it is worth looking for another recording of the song. */
    fun refuse(match: Track): Boolean {
        if (!SpotifyItem.ID.matches(match.spotifyId) || pending(match)) return false
        val all = refused.merge(match.spotifyId, setOf(match.id)) { a, b -> a + b }.orEmpty()
        prefs.edit().remove(match.spotifyId).apply()
        return all.size < MOST_REFUSED
    }
    /** What YouTube refuses can change with the account. */
    fun accountChanged() = refused.clear()
    suspend fun matches(items: List<SpotifyItem>): List<Track> = coroutineScope {
        items.filter { it.kind == "track" }.distinctBy { it.id }.take(40).map { item -> async {
            try { match(item) } catch (e: CancellationException) { throw e } catch (_: Exception) { null }
        } }.awaitAll().filterNotNull().distinctBy { it.libraryKey() }
    }
    suspend fun resolve(track: Track): Track {
        if (!pending(track)) return track
        return match(SpotifyItem(track.spotifyId, "track", track.title, track.artist, track.artwork, track.durationMs))
            ?: throw labs.rtensor.music.data.SourceException("SPOTIFY_MATCH", if (refused[track.spotifyId].isNullOrEmpty())
                "No verified audio match for this Spotify recording. Search for the song to choose a version."
                else "YouTube has this song but would not play it here. Search for the song to choose another version.")
    }
    companion object {
        private const val MOST_REFUSED = 3
        private const val TTL = 7 * 24 * 60 * 60 * 1000L
        fun pending(track: Track) = SpotifyItem.ID.matches(track.spotifyId) && track.id == "spotify:${track.spotifyId}"
        @Volatile private var shared: SpotifyTrackMatcher? = null
        fun get(context: Context): SpotifyTrackMatcher = shared ?: synchronized(this) {
            shared ?: labs.rtensor.music.data.YouTubeSource(context.applicationContext).let { SpotifyTrackMatcher(context.applicationContext, it::search, videos = it::videos) }.also { shared = it }
        }
    }
}

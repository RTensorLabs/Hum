package labs.rtensor.music.recommendations

import labs.rtensor.music.data.Track
import labs.rtensor.music.data.YouTubeSource
import labs.rtensor.music.spotify.SpotifyCatalogueException
import labs.rtensor.music.spotify.SpotifyTrackMatcher

/** Songs that go well after a song, from the provider chosen in Settings. The app and the background player ask the same way. */
internal class SongRadio(
    private val engine: () -> RecommendationEngine,
    private val youtube: YouTubeSource,
    private val matches: SpotifyTrackMatcher,
    private val spotify: suspend (Track, Collection<String>) -> List<Track>,
) {
    suspend fun after(seed: Track, exclude: Collection<String> = emptyList()): List<Track> {
        // Spotify has no mix for songs it does not carry; the music goes on with YouTube's for that song.
        val songs = if (engine() != RecommendationEngine.SPOTIFY) emptyList()
            else try { spotify(seed, exclude) } catch (e: SpotifyCatalogueException) { if (e.code == "NO_RADIO") emptyList() else throw e }
        return songs.ifEmpty { youtube.radio(matches.resolve(seed), exclude) }
    }
}

package labs.rtensor.music.spotify

import labs.rtensor.music.data.FeedEntry
import labs.rtensor.music.data.Track
import org.json.JSONObject

internal data class SpotifyItem(val id: String, val kind: String, val title: String, val artist: String,
    val artwork: String = "", val durationMs: Long = 0,
    /** When the listener added it to their library; 0 when Spotify did not say. */
    val addedAt: Long = 0) {
    val uri get() = "spotify:$kind:$id"
    fun track(): Track {
        require(kind == "track")
        return Track("spotify:$id", title, artist, "https://open.spotify.com/track/$id", artwork, durationMs, spotifyId = id)
    }
    fun entry() = FeedEntry(uri, title, artist, artwork, "spotify_$kind", uri, "", durationMs, artist)
    fun json() = JSONObject().put("id", id).put("kind", kind).put("title", title).put("artist", artist)
        .put("artwork", artwork).put("durationMs", durationMs)
    companion object {
        val ID = Regex("[A-Za-z0-9]{22}")
        fun parse(o: JSONObject): SpotifyItem {
            val item = SpotifyItem(o.getString("id"), o.getString("kind"), o.getString("title"),
                o.optString("artist"), o.optString("artwork"), o.optLong("durationMs"), o.optLong("addedAt"))
            require(ID.matches(item.id) && item.kind in setOf("track", "album", "playlist"))
            require(item.title.isNotBlank() && item.title.length <= 512 && item.artist.length <= 512)
            require(item.durationMs in 0..86_400_000 && item.artwork.length <= 2048)
            return item
        }
        fun from(entry: FeedEntry): SpotifyItem {
            val parts = entry.browseId.split(':')
            require(parts.size == 3 && parts[0] == "spotify")
            return parse(JSONObject().put("id", parts[2]).put("kind", parts[1]).put("title", entry.title)
                .put("artist", entry.artist.ifBlank { entry.subtitle }).put("artwork", entry.artwork).put("durationMs", entry.durationMs))
        }
    }
}

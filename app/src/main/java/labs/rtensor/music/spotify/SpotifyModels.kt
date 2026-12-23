package labs.rtensor.music.spotify

import labs.rtensor.music.data.FeedEntry
import labs.rtensor.music.data.Track
import org.json.JSONObject
import java.text.Normalizer
import java.util.Locale
import kotlin.math.abs

internal data class SpotifyItem(val id: String, val kind: String, val title: String, val artist: String,
    val artwork: String = "", val durationMs: Long = 0) {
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
                o.optString("artist"), o.optString("artwork"), o.optLong("durationMs"))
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

/**
 * Deliberately conservative: a missed match is preferable to another edition. [matches] is the same recording as both
 * services name it. [near] is only asked when nothing matches exactly: the same performance under another label
 * (a remaster, a single version) or credited to another of its artists.
 *
 * The Mac app follows the same rules (macOS/Sources/Providers.js); recording-match.json tests both.
 */
internal object SpotifyRecordingMatch {
    private val punctuation = Regex("[^\\p{L}\\p{N}]+")
    private val accents = Regex("[\\u0300-\\u036f]+")
    private val apostrophes = Regex("['’‘`´ʼ]")
    private val letters = mapOf("ø" to "o", "ł" to "l", "đ" to "d", "ß" to "ss", "æ" to "ae", "œ" to "oe", "&" to " and ")
    private val decoration = Regex("(?i)\\b(official|audio|video|lyrics?|visuali[sz]er|hd|hq)\\b")
    /** A film credit, (From "KING") or - From "KING": one service adds it to a song's title where the other leaves it out. */
    private val film = Regex("(?i)\\s*(?:[(\\[]\\s*from\\s+[\"“”]?([^)\\]\"“”]*)([^)\\]]*)[)\\]]|[-–—]\\s*from\\s+[\"“”'‘’]([^\"“”]*)(.*)$)")
    /** A guest named in the title. The other service may name them with the artists instead, but has to name them. */
    private val guest = Regex("(?i)\\s*(?:[(\\[]\\s*(?:feat\\.?|ft\\.?|featuring|with)\\s+([^)\\]]*)[)\\]]|\\s(?:feat\\.?|ft\\.|featuring)\\s+(.*)$)")
    private val names = Regex("(?i)\\s+(?:feat\\.?|ft\\.?|and|with|x)\\s+|[,;&]")
    private val year = Regex("\\b(?:19|20)[0-9]{2}\\b")
    private val part = Regex("\\s*(?:[(\\[]([^()\\[\\]]*)[)\\]]|\\s[-–—]\\s(.*)$)")
    private val label = Regex("(?i)\\s*(?:(?:19|20)[0-9]{2}\\s+)?(?:digital(?:ly)?\\s+)?(?:remaster(?:ed)?|radio edit|single|album|original|explicit|mono|stereo|soundtrack|bonus track)" +
        "(?:\\s+(?:version|edit|mix))?(?:\\s+(?:19|20)[0-9]{2})?\\s*")
    private val imitation = Regex("\\b(?:tribute|karaoke|covers?|lullaby|lullabies|style|famous|kids|players|orchestra|piano|instrumental)\\b")
    private val editions = listOf("live", "remix", "cover", "acoustic", "instrumental", "karaoke", "slowed", "sped", "remaster", "extended", "radio edit", "demo", "tribute")
        .map { it to Regex("\\b${Regex.escape(it)}(?:ed)?\\b") }

    private fun text(s: String): String {
        var value = Normalizer.normalize(s, Normalizer.Form.NFKD).replace(accents, "").lowercase(Locale.ROOT).replace(accents, "").replace(apostrophes, "")
        for ((from, to) in letters) value = value.replace(from, to)
        return value.replace(punctuation, " ").trim()
    }
    private fun filmOf(s: String) = film.find(s)?.let { text(it.groupValues[1] + it.groupValues[3]) }.orEmpty()
    /** Without the film's name. What follows it stays: (From "KING"/Arabic Version) is another version. */
    private fun withoutFilm(s: String) = s.replace(film) {
        val rest = (it.groupValues[2] + it.groupValues[4]).trim(' ', '"', '“', '”', '/', '-', '|')
        if (rest.isEmpty()) " " else " - $rest"
    }
    private fun version(s: String) = text(s).let { value -> editions.filter { it.second.containsMatchIn(value) }.map { it.first }.toSet() }
    private fun title(s: String) = text(withoutFilm(s.replace(guest, " ")).replace(decoration, " ")).replace(Regex("\\bremastered\\b"), "remaster")
    private fun unlabelled(s: String) = s.replace(part) { if (label.matches(it.groupValues[1] + it.groupValues[2])) "" else it.value }
    private fun artists(s: String) = s.split(names).map { text(it).removeSuffix(" topic").removePrefix("the ").trim() }.filter { it.isNotEmpty() }
    private fun words(s: String) = s.split(' ').toSet()
    private fun sameTitle(a: String, b: String): Boolean {
        if (a.isEmpty() || b.isEmpty()) return false
        if (a == b) return true
        val x = words(a); val y = words(b)
        return x.intersect(y).size * 2.0 / (x.size + y.size) >= .9
    }
    private fun guestsNamed(title: String, otherTitle: String, otherArtist: String): Boolean {
        val other = " ${text("$otherTitle $otherArtist")} "
        return artists(guest.find(title)?.let { it.groupValues[1] + it.groupValues[2] }.orEmpty()).all { " $it " in other }
    }
    /** "Dave Brubeck" and "The Dave Brubeck Quartet", but never a tribute act. */
    private fun sameAct(a: String, b: String): Boolean {
        if (a == b) return true
        val x = words(a); val y = words(b); val small = if (x.size < y.size) x else y; val large = if (x.size < y.size) y else x
        return small.size >= 2 && large.containsAll(small) && !imitation.containsMatchIn((large - small).joinToString(" "))
    }

    /** The recording to play for [item]: an exact match, without artists Spotify does not name if there is one, else a near one. */
    fun best(item: SpotifyItem, candidates: List<Track>): Track? {
        val exact = candidates.filter { matches(item, it) }
        val credits = " ${text("${item.title} ${item.artist}")} "
        return exact.firstOrNull { song -> artists(song.artist).all { " $it " in credits } } ?: exact.firstOrNull() ?: candidates.firstOrNull { near(item, it) }
    }
    fun matches(item: SpotifyItem, candidate: Track): Boolean = matches(item.title, item.artist, item.durationMs,
        candidate.title, candidate.artist, candidate.durationMs)
    fun matches(aTitle: String, aArtist: String, aDuration: Long, bTitle: String, bArtist: String, bDuration: Long): Boolean {
        if (!comparable(aTitle, aArtist, aDuration, bTitle, bArtist, bDuration, (aDuration * .02).toLong().coerceIn(2500, 6000))) return false
        if (version(aTitle) != version(bTitle)) return false
        if ("remaster" in version(aTitle) && year.findAll(aTitle).map { it.value }.toSet() != year.findAll(bTitle).map { it.value }.toSet()) return false
        return sameTitle(title(aTitle), title(bTitle)) && artists(aArtist).firstOrNull() in artists(bArtist)
    }
    fun near(item: SpotifyItem, candidate: Track): Boolean = near(item.title, item.artist, item.durationMs,
        candidate.title, candidate.artist, candidate.durationMs)
    fun near(aTitle: String, aArtist: String, aDuration: Long, bTitle: String, bArtist: String, bDuration: Long): Boolean {
        if (!comparable(aTitle, aArtist, aDuration, bTitle, bArtist, bDuration, (aDuration * .03).toLong().coerceIn(4000, 8000))) return false
        val a = unlabelled(withoutFilm(aTitle)); val b = unlabelled(withoutFilm(bTitle))
        return version(a) == version(b) && sameTitle(title(a), title(b)) &&
            artists(aArtist).any { x -> artists(bArtist).any { sameAct(x, it) } }
    }
    private fun comparable(aTitle: String, aArtist: String, aDuration: Long, bTitle: String, bArtist: String, bDuration: Long, tolerance: Long): Boolean {
        if (aDuration <= 0 || bDuration <= 0 || aArtist.isBlank() || bArtist.isBlank() || abs(aDuration - bDuration) > tolerance) return false
        val aFilm = filmOf(aTitle); val bFilm = filmOf(bTitle)
        if (aFilm.isNotEmpty() && bFilm.isNotEmpty() && aFilm != bFilm) return false
        return guestsNamed(aTitle, bTitle, bArtist) && guestsNamed(bTitle, aTitle, aArtist)
    }
    /** A second, shorter search for when the full title and every artist found nothing. */
    fun plainQuery(item: SpotifyItem): String = unlabelled(withoutFilm(item.title.replace(guest, " "))).trim() + " " +
        item.artist.substringBefore(", ").trim()
}

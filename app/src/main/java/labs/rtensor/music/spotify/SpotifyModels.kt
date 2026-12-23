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
 * Two services rarely write a song's title the same way, so titles are read, not compared as text: each is taken apart into
 * its core name, its guests, its film, its version (live, a remix, another language, part 2) and labels that change nothing
 * (a remaster, "Official Audio", a subtitle). The same core name, one of the same artists, the same version and the same
 * length make the same recording, whatever else is written. The more is left unsaid, the closer the length has to be.
 *
 * The Mac app does the same (macOS/Sources/Providers.js); recording-match.json and spotify-songs.json test both.
 */
internal object SpotifyRecordingMatch {
    private val accents = Regex("[\\u0300-\\u036f]+")
    private val apostrophes = Regex("['’‘`´ʼ]")
    private val punctuation = Regex("[^\\p{L}\\p{N}]+")
    private val letters = mapOf("ø" to "o", "ł" to "l", "đ" to "d", "ß" to "ss", "æ" to "ae", "œ" to "oe", "&" to " and ")
    private val bracket = Regex("[(\\[]([^()\\[\\]]*)[)\\]]")
    private val dash = Regex("\\s+(?:[-–—]+|\\|)\\s+")
    private val guestTail = Regex("(?i)\\s(?:feat\\.?|ft\\.?|featuring)\\s+(.*)$")
    private val guestTag = Regex("(?i)^\\s*(?:feat\\.?|ft\\.?|featuring|with)\\s+(.*)$")
    private val filmTag = Regex("(?i)^\\s*from\\s+(.*)$")
    private val names = Regex("(?i)\\s+(?:feat\\.?|ft\\.?|and|with)\\s+|[,;&]")
    private val year = Regex("(?:19|20)[0-9]{2}")
    private val digits = Regex("[0-9]+")
    private val decoration = "official audio video music lyric lyrics visualizer visualiser hd hq 4k mv clip".split(' ').toSet()
    private val labels = "remaster remastered digital digitally radio single album original version edit mix explicit clean mono stereo soundtrack bonus track deluxe anniversary edition ost motion picture the".split(' ').toSet()
    /** Every language's English name, from the system: "(Hindi)" or "- Spanish Version" is a recording of its own. */
    private fun languages() = Locale.getISOLanguages().filter { it.length == 2 }.map { Locale.forLanguageTag(it).getDisplayLanguage(Locale.ENGLISH).lowercase(Locale.ROOT) }
        .filter { name -> name.length > 2 && name.all(Char::isLetter) }.toSet() + setOf("mandarin", "cantonese")
    private val versions = ("live remix cover acoustic instrumental karaoke slowed sped nightcore extended demo tribute unplugged orchestral symphonic reprise interlude intro outro " +
        "session sessions medley mashup bootleg dub dubbed reverb 8d lofi piano acapella cappella part pt vol volume chapter act").split(' ').toSet() + languages()
    /** With a name in front these say which version it is: "Taylor's Version", "More Booty Mix". */
    private val named = "version mix edit remix flip rework".split(' ').toSet()
    private val imitation = "tribute karaoke cover covers lullaby lullabies style famous".split(' ').toSet()
    private val otherActs = imitation + "kids players orchestra piano instrumental".split(' ')

    /** Share of a song's length the two services may differ by, and its bounds in milliseconds. */
    private class Tolerance(val share: Double, val least: Long, val most: Long) { fun of(length: Long) = (length * share).toLong().coerceIn(least, most) }
    private val sameName = Tolerance(.02, 2500, 6000)
    private val otherLabel = Tolerance(.03, 4000, 8000)
    /** YouTube Music gives whole seconds, so this is "the same to the second". */
    private const val TO_THE_SECOND = 2000L
    private const val ALIKE = .9
    private const val LABEL_STEP = 1.0; private const val UNSAID_STEP = 3.0; private const val EXTRA_ARTIST_STEP = .5

    private fun text(s: String): String {
        var value = Normalizer.normalize(s, Normalizer.Form.NFKD).replace(accents, "").lowercase(Locale.ROOT).replace(accents, "").replace(apostrophes, "")
        for ((from, to) in letters) value = value.replace(from, to)
        return value.replace(punctuation, " ").trim()
    }
    private fun words(s: String) = s.split(' ').filter { it.isNotEmpty() }.toSet()
    private fun artists(s: String) = s.split(names).map { text(it).removeSuffix(" topic").removePrefix("the ").trim() }.filter { it.isNotEmpty() }
    private fun alike(a: String, b: String): Boolean {
        if (a.isEmpty() || b.isEmpty()) return false
        val x = words(a); val y = words(b)
        return a == b || x.intersect(y).size * 2.0 / (x.size + y.size) >= ALIKE
    }

    private class Title(raw: String) {
        val guests = mutableListOf<String>(); val films = mutableListOf<String>()
        val version = sortedSetOf<String>(); val label = sortedSetOf<String>(); val subtitles = mutableListOf<String>()
        /** The core name as it is written, to search with. */
        val name: String
        val core: String
        init {
            var rest = raw.trim(); val tags = mutableListOf<String>()
            // "(Everything I Do) I Do It for You": brackets at the start belong to the name.
            bracket.find(rest)?.takeIf { it.range.first == 0 && text(rest.substring(it.range.last + 1)).isNotEmpty() }?.let { rest = it.groupValues[1] + " " + rest.substring(it.range.last + 1) }
            while (true) {
                val found = bracket.find(rest) ?: break
                tags += found.groupValues[1]; rest = rest.replaceRange(found.range, " ")
            }
            val parts = rest.split(dash)
            tags += parts.drop(1)
            name = withoutGuest(parts[0]).trim().replace(Regex("\\s+"), " ")
            core = text(name)
            version += words(core).intersect(versions)
            tags.map(::withoutGuest).forEach(::read)
        }
        private fun withoutGuest(s: String) = guestTail.find(s)?.let { guests += artists(it.groupValues[1]); s.substring(0, it.range.first) } ?: s
        private fun read(tag: String) {
            guestTag.find(tag)?.let { guests += artists(it.groupValues[1]); return }
            for (piece in tag.split('/', ';', '|')) {
                val film = filmTag.find(piece)?.let { text(it.groupValues[1]) }
                if (film != null) { if (film.isNotEmpty()) films += film; continue }
                val all = words(text(piece)); val said = all - decoration
                if (said.isEmpty() || said.all { it.matches(digits) && !it.matches(year) } && all.size > said.size) continue
                val special = said.intersect(versions)
                when {
                    said.all { it in labels || it.matches(year) } -> label += said.map { if (it == "remastered") "remaster" else it } - "version" - "the"
                    special.isNotEmpty() -> version += special + said.filter { it.matches(digits) && !it.matches(year) && "live" !in special }
                    said.any { it in named || it.matches(digits) && !it.matches(year) } -> version += text(piece)
                    else -> subtitles += text(piece)
                }
            }
        }
        val whole get() = (listOf(core) + subtitles).joinToString(" ")
    }

    /** "Dave Brubeck" and "The Dave Brubeck Quartet", but never a tribute act. */
    private fun sameAct(a: String, b: String): Boolean {
        if (a == b) return true
        val x = words(a); val y = words(b); val small = if (x.size < y.size) x else y; val large = if (x.size < y.size) y else x
        return small.size >= 2 && large.containsAll(small) && (large - small).none { it in otherActs }
    }

    /** How far [song] is from [item]: null when it is another recording, 0 when both services say the same, more for each thing only one says. */
    private fun distance(item: SpotifyItem, song: Track): Double? {
        val length = abs(item.durationMs - song.durationMs)
        if (item.durationMs <= 0 || song.durationMs <= 0 || length > otherLabel.most) return null
        val a = Title(item.title); val b = Title(song.title)
        if (a.version != b.version || !(alike(a.core, b.core) || alike(a.whole, b.whole))) return null
        if (a.films.isNotEmpty() && b.films.isNotEmpty() && a.films.none { x -> b.films.any { it == x || alike(x, it) } }) return null
        val saidA = " ${text("${item.title} ${item.artist}")} "; val saidB = " ${text("${song.title} ${song.artist}")} "
        if (b.guests.any { " $it " !in saidA } || words(text(song.artist)).any { it in imitation && " $it " !in saidA }) return null
        val mine = artists(item.artist); val theirs = artists(song.artist)
        if (mine.none { x -> theirs.any { sameAct(x, it) } }) return null
        var steps = 0.0
        if (a.label != b.label) steps += LABEL_STEP
        if (mine.first() !in theirs) steps += LABEL_STEP
        // Something only one of them says could be another recording, so the length has to agree to the second.
        val differ = !alike(a.whole, b.whole); val unsaid = differ || a.guests.any { " $it " !in saidB }
        if (differ && a.subtitles.any { it !in b.subtitles } && b.subtitles.any { it !in a.subtitles }) return null
        if (unsaid) steps += UNSAID_STEP
        val most = when { unsaid -> TO_THE_SECOND; steps > 0 -> otherLabel.of(item.durationMs); else -> sameName.of(item.durationMs) }
        return if (length <= most) steps else null
    }

    /** Videos are often titled "Artist - Song". */
    private fun withoutArtist(song: Track): Track {
        val lead = artists(song.title.substringBefore(" - ", ""))
        return if (lead.isNotEmpty() && artists(song.artist).containsAll(lead)) song.copy(title = song.title.substringAfter(" - ")) else song
    }
    /** The recording to play for [item]: the closest one, and of equals the one YouTube puts first. */
    fun best(item: SpotifyItem, candidates: List<Track>): Track? {
        val said = " ${text("${item.title} ${item.artist}")} "
        return candidates.mapNotNull { song -> distance(item, withoutArtist(song))?.let { steps ->
            song to steps + (if (artists(song.artist).all { " $it " in said }) 0.0 else EXTRA_ARTIST_STEP)
        } }.minByOrNull { it.second }?.first
    }
    /** The same recording as both services name it. */
    fun matches(item: SpotifyItem, candidate: Track): Boolean = distance(item, candidate) == 0.0
    /** A second, shorter search for when the full title and every artist found nothing. */
    fun plainQuery(item: SpotifyItem): String = "${Title(item.title).name} ${item.artist.substringBefore(", ").trim()}"
}

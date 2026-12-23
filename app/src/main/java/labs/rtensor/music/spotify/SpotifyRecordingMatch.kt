package labs.rtensor.music.spotify

import labs.rtensor.music.data.Track
import org.json.JSONArray
import org.json.JSONObject
import java.text.Normalizer
import java.util.Locale
import kotlin.math.abs

/**
 * Two services rarely write a song's title the same way, so titles are read, not compared as text: each is taken apart into
 * its core name, its guests, its film, its kind (live, a remix, another language, part 2) with the details of that kind
 * (which concert, whose remix), and labels that change nothing (a remaster). The same name, kind, artists and length make
 * the same recording, whatever else is written. The more is left unsaid, the closer the length has to be.
 *
 * The Mac app has the same rules (macOS/Sources/SongMatching.js). Both read their words from song-title-words.json, and
 * recording-match.json and spotify-songs.json test both.
 */
internal object SpotifyRecordingMatch {
    /** [sure] when nothing speaks against it; otherwise only to be played when no search finds better. */
    class Match(val track: Track, val sure: Boolean, val exact: Boolean)

    private val vocabulary by lazy { Vocabulary(JSONObject(checkNotNull(javaClass.getResourceAsStream("/song-title-words.json")).bufferedReader().use { it.readText() })) }
    private val accents = Regex("[\\u0300-\\u036f]+")
    private val unseen = Regex("[\\u200b-\\u200f\\u2060\\ufe00-\\ufe0f\\ufeff]+")
    private val apostrophes = Regex("['’‘`´ʼ]")
    private val dollar = Regex("(?<=\\p{L})\\$(?=\\p{L})")
    private val exclamation = Regex("(?<=\\p{L})!(?=\\p{L})")
    private val initials = Regex("(?<![\\p{L}\\p{N}])(?:\\p{L}\\.){2,}")
    private val punctuation = Regex("[^\\p{L}\\p{N}\\p{M}]+")
    private val spaces = Regex("\\s+")
    private val letters = mapOf("ø" to "o", "ł" to "l", "đ" to "d", "ß" to "ss", "æ" to "ae", "œ" to "oe", "ı" to "i", "&" to " and ")
    private val opening = Regex("[（［【〔〈《\\[]")
    private val closing = Regex("[）］】〕〉》\\]]")
    private val musicVideo = Regex("(?i)\\bm/v\\b")
    private val quote = Regex("[「『]([^」』]+)[」』]")
    private val bracket = Regex("\\(([^()]*)\\)")
    private val dash = Regex("\\s+(?:[-–—]+|\\|)\\s+")
    private val composerLead = Regex("^([^:()|]+?)(?::|\\s[-–—])\\s+(\\S.*)$")
    // Classical titles: "Debussy: Suite bergamasque, L. 75: 3. Clair de lune" is the work, its number in a catalogue, and the movement.
    private val movementNumber = Regex("(?i)(?::|\\s[-–—])\\s+(\\d{1,2}|[ivx]+)\\.\\s+(?=\\S)")
    private val nickname = Regex("[\"“”„]([^\"“”„]+)[\"“”„]")
    private val numberOnly = Regex("no[0-9]+")
    private val pieces = Regex("[/;|]")
    private val guestTail = Regex("(?i)\\s(?:feat\\.?|ft\\.?|featuring)\\s+(.*)$")
    private val guestTag = Regex("(?i)^\\s*(?:feat\\.?|ft\\.?|featuring|with)\\s+(.*)$")
    private val filmTag = Regex("(?i)^\\s*from\\s+(.*)$")
    // "x" and "y" join two names only when another name follows: "Lil Nas X & Jack Harlow".
    private val names = Regex("(?i)\\s+(?:feat\\.?|ft\\.?|and|with|[xy](?=\\s+[\\p{L}\\p{N}])(?!\\s+(?:feat\\.?|ft\\.?|and|with|[xy])\\s))\\s+|[,;&/、，]")
    private val year = Regex("(?:19|20)[0-9]{2}")
    private val ordinal = Regex("[0-9]+(?:st|nd|rd|th)")
    private val roman = Regex("(?=.)(x{0,3})(ix|iv|v?i{0,3})")
    private val digits = Regex("[0-9]+")

    /** Share of a song's length the two services may differ by, and its bounds in milliseconds. */
    private class Tolerance(val share: Double, val least: Long, val most: Long) { fun of(length: Long) = (length * share).toLong().coerceIn(least, most) }
    private val lengthOfSame = Tolerance(.02, 2500, 6000)
    private val lengthOfRelabelled = Tolerance(.03, 4000, 8000)
    /** YouTube Music gives whole seconds, so this is "the same to the second". */
    private const val TO_THE_SECOND = 2000L
    /** The same song by the same artist, shorter or longer. */
    private const val OTHER_CUT = .25
    private const val LIKENESS = .9
    /** Letters a word needs before one different letter counts as another spelling of it. */
    private const val SPELLING_LENGTH = 5
    private const val LABEL_STEP = 1.0; private const val UNSAID_STEP = 3.0; private const val CUT_STEP = 10.0
    private const val MISSING_ARTIST_STEP = .1; private const val SECOND_STEP = .01; private const val EXTRA_ARTIST_STEP = .5

    private class Term(val value: String, val kind: String) {
        val words = split(value)
        /** Scripts written without spaces: the word can be anywhere in the text. */
        val anywhere = value.codePoints().anyMatch { Character.UnicodeScript.of(it) in UNSPACED }
    }
    private val UNSPACED = setOf(Character.UnicodeScript.HAN, Character.UnicodeScript.HIRAGANA, Character.UnicodeScript.KATAKANA, Character.UnicodeScript.HANGUL, Character.UnicodeScript.THAI)
    private class Vocabulary(json: JSONObject) {
        private fun JSONArray.strings() = (0 until length()).map(::getString)
        private fun JSONObject.strings() = keys().asSequence().associateWith(::getString)
        private fun set(name: String, json: JSONObject) = json.getJSONArray(name).strings().map(::plain).toSet()
        val labels = set("labels", json); val silent = set("silentLabels", json); val decoration = set("decoration", json); val named = set("named", json)
        val imitation = set("imitation", json); val sameActWords = set("sameActWords", json); val fillers = set("fillers", json); val sections = set("sections", json)
        val sameLabel = json.getJSONObject("sameLabel").strings().mapKeys { plain(it.key) }
        val parts = json.getJSONObject("parts").strings()
        private val catalogueNames = json.getJSONObject("catalogues").strings(); private val shortNames = json.getJSONArray("shortCatalogues").strings()
        val catalogues = shortNames.associateWith { it } + catalogueNames
        val catalogueNumber = Regex("(?i)(?:,\\s*(${catalogues.keys.joinToString("|")})|\\s(${catalogueNames.keys.joinToString("|")}))\\.?\\s*((?:[ivx]+[a-z]?:)?[0-9]+[a-z]?(?:/[0-9]+)?)(?![\\p{L}\\p{N}])")
        private val movements = set("movements", json)
        /** Whether a movement's name says which piece it is: every sonata has an "Allegro". */
        fun tellsPiece(words: List<String>) = words.any { it !in movements && it !in sections && it !in fillers && it.none(Char::isDigit) }
        val numbers = json.getJSONArray("numbers").strings().withIndex().associate { it.value to it.index }
        val terms: List<Term> = buildList {
            fun put(term: String, kind: String) { plain(term).takeIf { it.isNotEmpty() }?.let { add(Term(it, kind)) } }
            val kinds = json.getJSONObject("kinds")
            kinds.keys().forEach { kind -> kinds.getJSONArray(kind).strings().forEach { put(it, kind) } }
            // Every language, by its English and its own name, from the system: "(Hindi)" or "- Spanish Version" is a recording of its own.
            Locale.getISOLanguages().filter { it.length == 2 }.forEach { code ->
                val locale = Locale.forLanguageTag(code); val name = locale.getDisplayLanguage(Locale.ENGLISH); val own = locale.getDisplayLanguage(locale)
                if (name.length > 2 && name.all(Char::isLetter)) {
                    put(name, "language $code")
                    if (own.length > 2 && split(plain(own)).size == 1 && !own.equals(name, ignoreCase = true)) put(own, "language $code")
                }
            }
        }.sortedByDescending { it.words.size }
        val kindOf = terms.asReversed().filter { it.words.size == 1 }.associate { it.value to it.kind }
        /** These words are never a mere difference in spelling. */
        fun tellsApart(word: String) = word.any(Char::isDigit) || roman.matches(word) || word in kindOf || word in named
    }

    private fun split(s: String) = s.split(' ').filter { it.isNotEmpty() }
    private fun plain(s: String): String {
        var value = Normalizer.normalize(s, Normalizer.Form.NFKD).replace(accents, "").lowercase(Locale.ROOT).replace(accents, "").replace(unseen, "")
            .replace(apostrophes, "").replace(dollar, "s").replace(exclamation, "i").replace(initials) { it.value.replace(".", "") + " " }
        for ((from, to) in letters) value = value.replace(from, to)
        return value.replace(punctuation, " ").trim()
    }
    /** A name made only of signs ("$$$", "!!!") is compared as it is written. */
    private fun text(s: String) = plain(s).ifEmpty { s.trim().lowercase(Locale.ROOT) }
    private fun fromRoman(word: String): Int {
        val values = word.map { when (it) { 'i' -> 1; 'v' -> 5; else -> 10 } }
        return values.indices.sumOf { if (values[it] < (values.getOrNull(it + 1) ?: 0)) -values[it] else values[it] }
    }
    /** The words of a title, with "Pt. II", "Part Two" and "part 2" all read as "part2". */
    private fun titleWords(s: String): List<String> {
        val said = split(s); var at = 0
        return buildList {
            while (at < said.size) {
                val next = said.getOrNull(at + 1); val part = next?.let { vocabulary.parts[said[at]] }
                val count = if (part == null) null else if (digits.matches(next)) next.trimStart('0').ifEmpty { "0" } else vocabulary.numbers[next]?.toString() ?: if (roman.matches(next)) fromRoman(next).toString() else null
                if (count != null) { add(part + count); at += 2 } else { add(if (said[at] == "n") "and" else said[at]); at++ }
            }
        }
    }
    private fun artists(s: String) = s.split(names).map { text(it).removeSuffix(" topic").removePrefix("the ").trim() }.filter { it.isNotEmpty() }
    private fun near(a: String, b: String): Boolean {
        if (minOf(a.length, b.length) < SPELLING_LENGTH || abs(a.length - b.length) > 1 || vocabulary.tellsApart(a) || vocabulary.tellsApart(b)) return false
        // At most one letter different, missing or added.
        val start = a.commonPrefixWith(b).length
        return a.drop(start + if (a.length >= b.length) 1 else 0) == b.drop(start + if (b.length >= a.length) 1 else 0)
    }
    /** The words only one of the two has. */
    private class Leftover(val mine: List<String>, val theirs: List<String>, val respelled: Boolean)
    private fun leftover(a: List<String>, b: List<String>): Leftover {
        val y = b.toMutableList(); var x = a.filterNot(y::remove); val before = x.size
        x = x.filterNot { word -> y.indexOfFirst { near(word, it) }.takeIf { it >= 0 }?.let(y::removeAt) != null }
        return Leftover(x - vocabulary.fillers, y - vocabulary.fillers, x.size < before)
    }
    private enum class Name { SAME, RESPELLED, UNSAID }
    /** [Name.UNSAID] when one has a word more than the other; null for two different names. */
    private fun compared(a: List<String>, b: List<String>): Name? {
        if (a.joinToString("") == b.joinToString("")) return Name.SAME
        val left = leftover(a, b); val only = left.mine + left.theirs; val all = a.size + b.size
        if (only.isEmpty()) return if (left.respelled) Name.RESPELLED else Name.SAME
        return if (left.mine.isNotEmpty() && left.theirs.isNotEmpty() || only.any(vocabulary::tellsApart) || (all - only.size).toDouble() / all < LIKENESS) null else Name.UNSAID
    }

    private class Title(raw: String) {
        val guests = mutableListOf<String>(); val films = mutableListOf<List<String>>()
        val kinds = sortedSetOf<String>(); val details = mutableListOf<String>(); val label = sortedSetOf<String>(); val subtitle = mutableListOf<String>()
        /** The core name as it is written, to search with. */
        val name: String
        val core: List<String>
        /** The core name without the work it is from, and whether there is one. */
        val movement: List<String>
        val hasWork: Boolean
        val catalogue = sortedMapOf<String, String>()
        /** Every word that says which recording this is, wherever in the title it stands. */
        val whole: List<String>
        private val tagged = mutableListOf<String>()
        init {
            var numbered = false; val nicknames = mutableListOf<String>()
            var said = raw.replace(movementNumber) { numbered = true; ": no ${it.groupValues[1]} " }.replace(vocabulary.catalogueNumber) {
                catalogue[vocabulary.catalogues.getValue(it.groupValues[1].ifEmpty { it.groupValues[2] }.lowercase(Locale.ROOT))] = it.groupValues[3].lowercase(Locale.ROOT); ""
            }
            if (numbered || catalogue.isNotEmpty()) said = said.replace(nickname) { nicknames += it.groupValues[1]; " " }
            var rest = said.replace(opening, "(").replace(closing, ")").replace(musicVideo, "mv").trim(); val tags = mutableListOf<String>()
            // "(Everything I Do) I Do It for You": brackets at the start belong to the name.
            bracket.find(rest)?.takeIf { it.range.first == 0 && plain(bracket.replaceFirst(rest.substring(it.range.last + 1), "")).isNotEmpty() }
                ?.let { rest = it.groupValues[1] + " " + rest.substring(it.range.last + 1) }
            while (true) {
                val found = bracket.find(rest) ?: break
                if (plain(rest.removeRange(found.range)).isEmpty()) break // Nothing else is left: the name itself is in brackets.
                tags += found.groupValues[1]; rest = rest.replaceRange(found.range, " ")
            }
            val parts = rest.split(dash)
            name = withoutGuest(parts[0]).trim().replace(spaces, " ")
            core = titleWords(text(name))
            hasWork = ": " in name
            movement = if (hasWork) titleWords(text(name.substringAfterLast(": "))).let { if (it.firstOrNull()?.let(numberOnly::matches) == true) it.drop(1) else it } else core
            (tags + nicknames + parts.drop(1)).map(::withoutGuest).forEach(::read)
            val words = vocabulary
            whole = (core.map { words.kindOf[it] ?: it } + tagged).filter { it !in words.silent && it !in words.fillers }.sorted()
        }
        private fun withoutGuest(s: String) = guestTail.find(s)?.let { guests += artists(it.groupValues[1]); s.substring(0, it.range.first) } ?: s
        private fun read(tag: String) {
            val words = vocabulary
            guestTag.find(tag)?.let { found ->
                if (split(plain(found.groupValues[1])).any { it !in words.decoration }) guests += artists(found.groupValues[1])
                return
            }
            for (piece in tag.split(pieces)) {
                filmTag.find(piece)?.let { film -> plain(film.groupValues[1]).takeIf { it.isNotEmpty() }?.let { films += titleWords(it) } } ?: readPiece(titleWords(plain(piece)), words)
            }
        }
        private fun readPiece(all: List<String>, words: Vocabulary) {
            var said = all - words.decoration
            if (said.isEmpty() || said.size < all.size && said.all { digits.matches(it) && !year.matches(it) }) return
            val found = linkedSetOf<String>()
            for (term in words.terms) {
                if (term.anywhere) {
                    if (said.any { term.value in it }) { found += term.kind; said = said.filterNot { term.value in it } }
                } else {
                    val at = said.windowed(term.words.size).indexOf(term.words)
                    if (at >= 0) { found += term.kind; said = said.take(at) + said.drop(at + term.words.size) }
                }
            }
            val hasLabel = said.any { it in words.labels }; val named = said.filter { it in words.named }
            val other = said - words.labels - words.named - words.fillers
            when {
                found.isNotEmpty() -> { kinds += found; details += other; tagged += found; tagged += other }
                other.all { hasLabel && (year.matches(it) || ordinal.matches(it)) } -> label += (said - words.silent - words.fillers).map { words.sameLabel[it] ?: it }
                else -> {
                    val (counted, unknown) = other.partition { word -> word.any(Char::isDigit) && !year.matches(word) }
                    kinds += counted
                    if (named.isNotEmpty() && unknown.isNotEmpty()) { kinds += "version"; details += unknown } else subtitle += unknown
                    tagged += other; tagged += named - words.silent
                }
            }
        }
    }

    private fun sameWords(a: String, b: String) = a.replace(" ", "") == b.replace(" ", "")
    /** "Dave Brubeck" and "The Dave Brubeck Quartet", but never a tribute act. */
    private fun sameAct(a: String, b: String, respelled: Boolean = true): Boolean {
        if (sameWords(a, b)) return true
        val (small, large) = listOf(split(a), split(b)).sortedBy { it.size }
        if (small.size == large.size) return respelled && small.zip(large).all { (x, y) ->
            // "Berliner Philharmoniker" and "Berlin Philharmonic".
            val shared = x.commonPrefixWith(y).length
            x == y || near(x, y) || shared >= SPELLING_LENGTH && shared >= minOf(x.length, y.length) * .75
        }
        return small.size >= 2 && large.containsAll(small) && (large - small.toSet()).all { it in vocabulary.sameActWords }
    }

    /** How far [song] is from [item]: null when it is another recording, 0 when both services say the same, more for each thing only one says. */
    private fun distance(item: SpotifyItem, song: Track): Double? {
        val length = item.durationMs; val apart = abs(length - song.durationMs)
        if (length <= 0 || song.durationMs <= 0 || apart > maxOf((length * OTHER_CUT).toLong(), lengthOfRelabelled.of(length))) return null
        val a = Title(item.title); val b = Title(song.title)
        var steps = if (a.label == b.label) 0.0 else LABEL_STEP; var unsaid = false; var respelled = false; var shortened = false; var withoutWork = false
        if (a.catalogue.any { (kind, number) -> b.catalogue[kind].let { it != null && it != number } }) return null
        if (a.whole != b.whole) {
            if (a.kinds != b.kinds) return null
            // The names alone, or all the words when one title uses a dash where the other has none.
            val named = compared(a.core, b.core) ?: Name.SAME.takeIf {
                a.hasWork != b.hasWork && vocabulary.tellsPiece(a.movement) && compared(a.movement, b.movement) == Name.SAME
            }?.also { shortened = true; withoutWork = true }
            val name = named ?: compared(a.whole, b.whole) ?: return null
            if (name == Name.UNSAID) unsaid = true else if (name == Name.RESPELLED) { respelled = true; steps += LABEL_STEP }
            // Which remix, which concert, which subtitle: two different answers are two recordings, one answer leaves a doubt.
            if (named != null) for (left in listOf(leftover(a.details, b.details), leftover(a.subtitle, b.subtitle))) {
                if (left.mine.isNotEmpty() && left.theirs.isNotEmpty()) return null
                if (left.mine.isNotEmpty() || left.theirs.isNotEmpty()) unsaid = true
            }
        }
        if (a.catalogue.keys != b.catalogue.keys) shortened = true
        if (a.films.isNotEmpty() && b.films.isNotEmpty() && a.films.none { x -> b.films.any { y -> leftover(x, y).let { it.mine.isEmpty() || it.theirs.isEmpty() } } }) return null
        val saidA = " ${text("${item.title} ${item.artist}")} "; val saidB = " ${text("${song.title} ${song.artist}")} "
        if (b.guests.any { " $it " !in saidA } || split(text(song.artist)).any { it in vocabulary.imitation && " $it " !in saidA }) return null
        if (a.guests.any { " $it " !in saidB }) unsaid = true
        val mine = artists(item.artist); val theirs = artists(song.artist); val everyone = mine + a.guests; val credited = theirs + b.guests
        val absent = mine.filter { x -> credited.none { sameAct(x, it) } }; val extra = theirs.filter { y -> everyone.none { sameAct(it, y) } }
        // One shared name is not enough: every performance of a symphony credits its composer.
        if (absent.size == mine.size || absent.isNotEmpty() && extra.isNotEmpty()) return null
        // Without its work or catalogue number a piece is only known by who plays it; the composer, named first, may be left out too.
        if (shortened && (extra.isNotEmpty() || absent.any { withoutWork || it != mine.first() })) return null
        if (theirs.none { sameWords(it, mine.first()) }) steps += LABEL_STEP
        // A letter apart can be a spelling ("color") or another name altogether ("Stars" and "Scars", "Prince" and "Princess").
        if (mine.none { x -> credited.any { sameAct(x, it, respelled = false) } }) respelled = true
        if (extra.isNotEmpty()) steps += EXTRA_ARTIST_STEP else if (absent.isNotEmpty()) steps += minOf(EXTRA_ARTIST_STEP, absent.size * MISSING_ARTIST_STEP)
        val most = if (unsaid) TO_THE_SECOND else if (shortened || steps >= LABEL_STEP) lengthOfRelabelled.of(length) else lengthOfSame.of(length)
        // Of two that are otherwise alike, the one closer in length.
        if (apart <= most) return steps + apart / 1000 * SECOND_STEP + if (unsaid || respelled || shortened) UNSAID_STEP else 0.0
        // Not this very recording, but the artist's own song in another length.
        if (unsaid || respelled || shortened || a.kinds.isNotEmpty() || absent.isNotEmpty() || extra.isNotEmpty() || apart > length * OTHER_CUT || a.core.all { it in vocabulary.sections }) return null
        return CUT_STEP * (1 + apart.toDouble() / length) + steps
    }

    /** Videos are often titled "Artist - Song", or "Artist「Song」" in Japan. */
    private fun withoutArtist(song: Track): Track {
        val by = artists(song.artist)
        fun isArtist(s: String) = artists(s).let { it.isNotEmpty() && by.containsAll(it) }
        quote.find(song.title)?.takeIf { isArtist(song.title.substring(0, it.range.first)) && split(plain(song.title.substring(it.range.last + 1))).all { word -> word in vocabulary.decoration } }
            ?.let { return song.copy(title = it.groupValues[1]) }
        val lead = dash.find(song.title)?.takeIf { isArtist(song.title.substring(0, it.range.first)) } ?: return song
        return song.copy(title = song.title.substring(lead.range.last + 1))
    }
    /** "Debussy" and "J.S. Bach" for "Claude Debussy" and "Johann Sebastian Bach". */
    private fun isComposer(lead: String, artist: String): Boolean {
        val said = split(plain(lead)); val full = split(artist); val first = said.dropLast(1); val others = full.dropLast(1)
        return said.isNotEmpty() && said.last() == full.lastOrNull() && (others.containsAll(first) || first.joinToString("") == others.joinToString("") { it.take(1) })
    }
    /** The composer is an artist on one service and the start of the title on the other: the title without it, and the artists with
     *  it. Only for a performer both name: a stranger's upload is not the artist's. */
    private fun withoutComposer(title: String, artist: String, otherArtist: String): Pair<String, String> {
        val found = composerLead.find(title) ?: return title to artist
        val own = artists(artist); val theirs = artists(otherArtist)
        val composer = (own + theirs).firstOrNull { isComposer(found.groupValues[1], it) }
        if (composer == null || own.none { x -> x != composer && theirs.any { y -> y != composer && sameAct(x, y) } }) return title to artist
        return found.groupValues[2] to if (composer in own) artist else "$artist, $composer"
    }
    private fun apart(item: SpotifyItem, song: Track): Double? {
        val named = withoutArtist(song)
        val (title, artist) = withoutComposer(item.title, item.artist, named.artist); val (songTitle, songArtist) = withoutComposer(named.title, named.artist, item.artist)
        return distance(item.copy(title = title, artist = artist), named.copy(title = songTitle, artist = songArtist))
    }
    /** The recording to play for [item]: the closest one, and of equals the one YouTube puts first. */
    fun closest(item: SpotifyItem, candidates: List<Track>): Match? = candidates.mapNotNull { song -> apart(item, song)?.let { song to it } }
        .minByOrNull { it.second }?.let { (song, steps) -> Match(song, sure = steps < UNSAID_STEP, exact = steps < LABEL_STEP) }
    fun best(item: SpotifyItem, candidates: List<Track>): Track? = closest(item, candidates)?.track
    /** The same recording as both services name it. */
    fun matches(item: SpotifyItem, candidate: Track): Boolean = closest(item, listOf(candidate))?.exact == true
    /** A second, shorter search for when the full title and every artist found nothing. */
    fun plainQuery(item: SpotifyItem): String = "${Title(item.title).name} ${item.artist.substringBefore(", ").trim()}".trim()
}

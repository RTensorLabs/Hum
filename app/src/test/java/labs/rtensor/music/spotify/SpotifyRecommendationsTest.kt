package labs.rtensor.music.spotify

import android.content.Context
import android.net.Uri
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.*
import labs.rtensor.music.data.*
import labs.rtensor.music.recommendations.RecommendationEngine
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.Locale

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class SpotifyRecommendationsTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val first = SpotifyItem("a".repeat(22), "track", "Afterimage", "Mira", durationMs = 180000)
    private val next = first.copy(id = "b".repeat(22), title = "Daylight")
    private val youtube = Track("yt:abcdefghijk", first.title, "Mira - Topic", "https://music.youtube.com/watch?v=abcdefghijk", durationMs = 181000)
    private class Api(val respond: suspend (String, JSONObject) -> JSONObject) : SpotifyCatalogueAccess {
        val calls = mutableListOf<String>(); var closed = false
        override suspend fun request(operation: String, args: JSONObject): JSONObject { calls += operation; return respond(operation, args) }
        override fun close() { closed = true }
    }
    private fun page(vararg items: SpotifyItem) = JSONObject().put("items", JSONArray().apply { items.forEach { put(it.json()) } })
    private fun home() = JSONObject().put("sections", JSONArray().put(JSONObject().put("title", "Made for you").put("items", JSONArray().put(first.json()))))

    private fun list(letter: String, title: String, added: Long) = SpotifyItem(letter.repeat(22), "playlist", title, "").json().put("addedAt", added)
    private fun lists(next: Int, vararg rows: JSONObject) = JSONObject().put("items", JSONArray(rows.toList())).put("nextOffset", next)
    @Test fun everyPlaylistIsListedNewestFirstAndAskedForAgainEachTime() = runBlocking {
        var made = false
        val api = Api { operation, args -> when {
            operation == "profile" -> JSONObject().put("name", "Listener")
            args.getInt("offset") == 0 -> if (made) lists(50, list("n", "Made just now", 9000), list("p", "Pinned", 10)) else lists(50, list("p", "Pinned", 10), list("o", "Older", 500))
            else -> lists(-1, list("t", "This week", 7000), list("p", "Pinned", 10), list("u", "No date", 0))
        } }
        val spotify = SpotifyRecommendations(context, api) { 1_000_000L }
        assertTrue(spotify.verify())
        assertEquals(listOf("This week", "Older", "Pinned", "No date"), spotify.playlists().map { it.title })
        made = true
        val again = spotify.playlists()
        assertEquals("Made just now", again.first().title)
        assertEquals("spotify:playlist:" + "n".repeat(22), again.first().browseId); assertEquals("spotify_playlist", again.first().kind)
    }
    @Test fun aRepeatedPlaylistPageEndsWithAnErrorInsteadOfLoopingForever() = runBlocking {
        val spotify = SpotifyRecommendations(context, Api { operation, _ -> if (operation == "profile") JSONObject().put("name", "Listener") else lists(50, list("p", "Pinned", 10)) })
        assertTrue(spotify.verify())
        assertTrue(runCatching { withTimeout(5000) { spotify.playlists() } }.exceptionOrNull() is IllegalStateException)
    }

    @Test fun sourcePreferenceDefaultsToYoutubeAndSurvivesRecreation() {
        val store = LibraryStore(context)
        assertEquals(RecommendationEngine.YOUTUBE, store.recommendationEngine)
        store.recommendationEngine = RecommendationEngine.SPOTIFY
        assertEquals(RecommendationEngine.SPOTIFY, LibraryStore(context).recommendationEngine)
        assertEquals(RecommendationEngine.YOUTUBE, RecommendationEngine.parse("unknown-future-source"))
    }
    @Test fun spotifyDiscoveryIdentitySurvivesMatchingAndJsonWithoutChangingOldTrackKeys() {
        val placeholder = first.track()
        val matched = youtube.copy(spotifyId = first.id)
        assertEquals(placeholder.libraryKey(), matched.libraryKey())
        assertEquals(matched, Track.fromJson(matched.json()))
        assertEquals(placeholder, first.entry().asTrack())
        assertEquals("abcdefghijk", youtube.libraryKey())
        assertEquals("local:content://owned/one", youtube.copy(source = Source.LOCAL, url = "content://owned/one", spotifyId = first.id).libraryKey())
        assertEquals("", Track.fromJson(youtube.json().put("spotifyId", "malformed")).spotifyId)
    }
    @Test fun strictRecordingMatchRejectsWrongArtistEditionDurationAndUnknownDuration() {
        assertTrue(SpotifyRecordingMatch.matches(first, youtube.copy(title = "Afterimage (Official Audio)")))
        for (bad in listOf(youtube.copy(artist = "Mira Tribute"), youtube.copy(artist = "Another Artist"),
            youtube.copy(title = "Afterimage (Live)"), youtube.copy(title = "Afterimage (Remix)"),
            youtube.copy(durationMs = 0), youtube.copy(durationMs = 195000))) assertFalse(bad.toString(), SpotifyRecordingMatch.matches(first, bad))
        assertFalse(SpotifyRecordingMatch.matches(first.copy(title = "Afterimage (2011 Remastered)"), youtube.copy(title = "Afterimage (2020 Remastered)")))
        val original = Locale.getDefault()
        try { Locale.setDefault(Locale.forLanguageTag("tr")); assertTrue(SpotifyRecordingMatch.matches(first.copy(title = "MIRROR"), youtube.copy(title = "Mirror"))) }
        finally { Locale.setDefault(original) }
    }
    @Test fun matchCacheCoalescesConcurrentSearchesExpiresAndNeverStoresMediaUrls() = runBlocking {
        var now = 1000L; var searches = 0
        val release = CompletableDeferred<Unit>()
        val matcher = SpotifyTrackMatcher(context, { searches++; release.await(); listOf(youtube.copy(title = "Afterimage (Live)"), youtube) }, { now })
        val a = async(start = CoroutineStart.UNDISPATCHED) { matcher.resolve(first.track()) }
        val b = async(start = CoroutineStart.UNDISPATCHED) { matcher.resolve(first.track()) }
        assertEquals(1, searches); release.complete(Unit)
        assertEquals(a.await(), b.await()); assertEquals(first.id, a.await().spotifyId)
        assertFalse(SpotifyTrackMatcher.pending(a.await()))
        val restored = SpotifyTrackMatcher(context, { searches++; listOf(youtube) }, { now })
        assertEquals(a.await(), restored.resolve(first.track())); assertEquals(1, searches)
        now += 8 * 24 * 60 * 60 * 1000L
        restored.resolve(first.track()); assertEquals(2, searches)
        assertEquals(youtube, restored.resolve(youtube))
        val stored = context.getSharedPreferences("spotify_recording_matches_v1", Context.MODE_PRIVATE).all.toString()
        assertTrue(stored.contains("music.youtube.com")); assertFalse(stored.contains("googlevideo"))
    }
    @Test fun unresolvedRecordingDoesNotSilentlyPlayFirstSearchResult() = runBlocking {
        val matcher = SpotifyTrackMatcher(context, { listOf(youtube.copy(title = "Afterimage (Cover)")) })
        val failure = runCatching { matcher.resolve(first.track()) }.exceptionOrNull()
        assertTrue(failure is SourceException); assertTrue(failure!!.message!!.contains("No verified audio match"))
    }
    @Test fun catalogueLoadsLazilyCachesHomeAndKeepsProviderRadioOrderWithoutHistoryCandidates() = runBlocking {
        var now = 1000L
        val api = Api { op, args -> when (op) {
            "profile" -> JSONObject().put("name", "Listener")
            "home" -> home()
            "library" -> JSONObject().put("sections", JSONArray())
            "radio" -> { assertEquals(first.id, args.getString("id")); page(next, first, next, next.copy(id = "c".repeat(22))) }
            else -> error("Unexpected operation $op")
        } }
        val backend = SpotifyRecommendations(context, api, { now })
        assertTrue(backend.verify())
        val feed = backend.home(); backend.home()
        assertEquals(1, api.calls.count { it == "home" }); assertEquals(first.entry(), feed.sections.single().items.single())
        assertEquals(listOf("spotify:${next.id}", "spotify:${"c".repeat(22)}"), backend.radio(first.track(), emptyList()).map { it.id })
        assertTrue(backend.radio(first.track(), listOf("spotify:${next.id}")).none { it.spotifyId == next.id })
        assertEquals(listOf("profile", "home", "library", "radio"), api.calls)
        assertTrue(backend.radio(youtube.copy(source = Source.LOCAL), emptyList()).isEmpty())
        now += 11 * 60 * 1000L; backend.home(); assertEquals(2, api.calls.count { it == "home" })
    }
    @Test fun pullingToRefreshAsksSpotifyAgainAndAnIncompleteLibraryIsNotKept() = runBlocking {
        var now = 1000L; var missing = true
        val api = Api { op, _ -> when (op) {
            "profile" -> JSONObject().put("name", "Listener")
            "home" -> home()
            else -> JSONObject().put("sections", JSONArray()).put("unavailable", JSONArray().apply { if (missing) put("Your playlists") })
        } }
        val backend = SpotifyRecommendations(context, api, { now }); backend.verify()
        backend.home(); backend.home()
        assertEquals(1, api.calls.count { it == "home" }); assertEquals("a missing part is asked for again", 2, api.calls.count { it == "library" })
        missing = false; backend.home(); backend.home(); assertEquals(3, api.calls.count { it == "library" })
        now += 1000; backend.home(fresh = true)
        assertEquals(2, api.calls.count { it == "home" }); assertEquals(4, api.calls.count { it == "library" })
    }
    @Test fun searchKeepsSpotifysOrderAndUsesYouTubesRecordingWhereBothHaveTheSong() {
        val song = SpotifyItem("d".repeat(22), "track", "Afterimage", "Mira", "", 180_000)
        val onlySpotify = SpotifyItem("e".repeat(22), "track", "Brand new", "Mira", "", 200_000)
        val same = Track("yt:aaaaaaaaaaa", "Afterimage", "Mira", "https://www.youtube.com/watch?v=aaaaaaaaaaa", "", 180_500)
        val other = Track("yt:bbbbbbbbbbb", "Something else", "Someone", "https://www.youtube.com/watch?v=bbbbbbbbbbb", "", 100_000)
        val merged = SpotifyRecommendations.mergeSearch(listOf(onlySpotify.track(), song.track()), listOf(other, same))
        assertEquals(listOf("spotify:${onlySpotify.id}", same.id, other.id), merged.map { it.id })
        assertEquals(song.id, merged[1].spotifyId)
    }
    @Test fun englishSongsMatchAcrossEveryWayTheServicesNameThem() {
        val cases = org.json.JSONArray(checkNotNull(javaClass.getResource("/recording-match.json")).readText())
        val wrong = (0 until cases.length()).map(cases::getJSONArray).mapNotNull { c ->
            val song = SpotifyItem(first.id, "track", c.getString(0), c.getString(1), "", c.getLong(2))
            val other = youtube.copy(title = c.getString(3), artist = c.getString(4), durationMs = c.getLong(5))
            val found = SpotifyRecordingMatch.closest(song, listOf(other)).let { if (it == null) "no" else if (it.exact) "exact" else if (it.sure) "close" else "doubtful" }
            if (found == c.getString(6)) null else "$found instead of $c"
        }
        assertEquals("", wrong.joinToString("\n"))
    }
    /** The same checks as the Mac's page.test.mjs. */
    @Test fun everySongOfEveryGenreMatchesHoweverYouTubeLabelsItAndNeverAnotherVersion() {
        val songs = org.json.JSONArray(checkNotNull(javaClass.getResource("/spotify-songs.json")).readText())
        val wrong = (0 until songs.length()).map(songs::getJSONArray).flatMap { row ->
            val title = row.getString(0); val artist = row.getString(1); val ms = row.getLong(2); val names = artist.split(", ")
            val song = SpotifyItem(first.id, "track", title, artist, "", ms)
            fun found(t: String, a: String = artist, length: Long = ms) = SpotifyRecordingMatch.best(song, listOf(youtube.copy(title = t, artist = a, durationMs = length))) != null
            val yes = listOf("itself" to found(title), "rounded" to found(title, length = (ms + 999) / 1000 * 1000), "capitals" to found(title.uppercase()),
                "official audio" to found("$title (Official Audio)"), "video" to found("${names[0]} - $title (Official Music Video)", names[0]),
                "first artist" to found(title, names[0]), "&" to found(title, names.joinToString(" & ")), "topic" to found(title, names[0] + " - Topic"),
                "remaster" to found("$title (Remastered)"), "explicit" to found("$title (Explicit)"), "album version" to found("$title (Album Version)"),
                "a film" to ("from" in title.lowercase() || found("$title (From \"Some Film\")")), "any subtitle" to found("$title (Some Subtitle)"))
            val no = listOf("live" to found("$title (Live)"), "remix" to ("remix" !in title.lowercase() && found("$title (Remix)")), "acoustic" to found("$title (Acoustic)"),
                "karaoke" to found("$title (Karaoke)"), "slowed" to found("$title (Slowed + Reverb)"), "language" to found("$title (Spanish Version)"), "part" to found("$title (Part 2)"),
                "another artist" to found(title, "Somebody Else"), "tribute" to found(title, names[0] + " Tribute Band"), "another length" to found(title, length = ms * 13 / 10),
                "another song" to found("Something Different"), "another guest" to found("$title (feat. Somebody Else)"))
            yes.filter { !it.second }.map { "missed ${it.first}: $title / $artist" } + no.filter { it.second }.map { "wrongly took ${it.first}: $title / $artist" }
        }
        assertTrue(songs.length() > 100); assertEquals("", wrong.joinToString("\n"))
    }
    @Test fun anExactRecordingComesBeforeANearOneAndAShorterSearchHelpsWhenNothingIsFound() = runBlocking {
        val song = first.copy(title = "Afterimage - 2011 Remaster")
        val near = youtube.copy(id = "yt:BBBBBBBBBBB", title = "Afterimage"); val exact = youtube.copy(title = "Afterimage (Remastered 2011)")
        assertEquals(exact, SpotifyRecordingMatch.best(song, listOf(near, exact)))
        assertEquals(near, SpotifyRecordingMatch.best(song, listOf(near)))
        val queries = mutableListOf<String>()
        val matcher = SpotifyTrackMatcher(context, { queries += it; if (queries.size == 1) emptyList() else listOf(near) })
        assertEquals(near.id, matcher.match(song.copy(id = "Z".repeat(22)))?.id)
        assertEquals(listOf("Afterimage - 2011 Remaster ${song.artist}", "Afterimage ${song.artist.substringBefore(", ")}"), queries)
    }
    @Test fun aSongThatIsOnlyAVideoOnYouTubeStillPlays() = runBlocking {
        val matcher = SpotifyTrackMatcher(context, { emptyList() }, videos = { listOf(youtube.copy(title = "Someone - ${first.title}", artist = "A Fan"),
            youtube.copy(title = "${first.artist.substringBefore(", ")} - ${first.title} (Official Music Video)")) })
        assertEquals(youtube.id, matcher.match(first.copy(id = "Y".repeat(22)))?.id)
    }
    @Test fun aFilmCreditInTheTitleDoesNotHideTheSameRecording() {
        fun same(a: String, b: String, ms: Long = 316_000) = SpotifyRecordingMatch.matches(first.copy(title = a, artist = "Sachin-Jigar, Ed Sheeran", durationMs = 315_000), youtube.copy(title = b, artist = "Sachin-Jigar", durationMs = ms))
        assertTrue(same("Tu Mil Jaaye (From \"KING\")", "Tu Mil Jaaye"))
        assertTrue(same("Tujhko - From “Cocktail 2”", "Tujhko (From \"Cocktail 2\")"))
        assertTrue(same("Chann (Ranjha Jogiya [From \"Udta Teer\"])", "Chann (Ranjha Jogiya)"))
        assertFalse("another version", same("Tu Mil Jaaye (From \"KING\")", "Tu Mil Jaaye (Arabic Version) (From \"KING\")"))
        assertFalse("another film", same("Title Song (From \"One\")", "Title Song (From \"Two\")"))
        assertFalse("a remix", same("Tu Mil Jaaye (From \"KING\")", "Tu Mil Jaaye (Remix)"))
        assertFalse("another length", same("Tu Mil Jaaye (From \"KING\")", "Tu Mil Jaaye", 290_000))
        assertFalse("a featured artist can be another recording", same("Levitating (feat. DaBaby)", "Levitating"))
    }
    @Test fun concurrentHomeRequestsShareOneProviderCall() = runBlocking {
        val wait = CompletableDeferred<JSONObject>()
        val api = Api { op, _ -> if (op == "profile") JSONObject().put("name", "Listener") else wait.await() }
        val backend = SpotifyRecommendations(context, api); backend.verify()
        val a = async(start = CoroutineStart.UNDISPATCHED) { backend.home() }
        val b = async(start = CoroutineStart.UNDISPATCHED) { backend.home() }
        assertEquals(1, api.calls.count { it == "home" }); wait.complete(home())
        assertEquals(a.await(), b.await())
    }
    @Test fun disconnectInvalidatesPendingFeedAndLateSignInCannotRestoreTheAccount() = runBlocking {
        val wait = CompletableDeferred<JSONObject>(); var delayed = false
        val api = Api { op, _ -> when {
            op == "disconnect" -> JSONObject()
            delayed -> wait.await()
            else -> JSONObject().put("name", "Listener")
        } }
        val backend = SpotifyRecommendations(context, api); backend.verify(); delayed = true
        val pending = async(start = CoroutineStart.UNDISPATCHED) { runCatching { backend.home() } }
        backend.disconnect(); wait.complete(home())
        assertTrue(pending.await().exceptionOrNull() is CancellationException); assertFalse(backend.state.value.connected); assertTrue(api.closed)
        val loginWait = CompletableDeferred<JSONObject>()
        val auth = SpotifyRecommendations(context, Api { op, _ -> if (op == "profile") loginWait.await() else JSONObject() })
        val login = async(start = CoroutineStart.UNDISPATCHED) { auth.verify() }
        auth.cancel(); loginWait.complete(JSONObject().put("name", "Stale listener"))
        assertFalse(login.await()); assertFalse(auth.state.value.connected)
        assertFalse(context.getSharedPreferences("spotify_profile", Context.MODE_PRIVATE).getBoolean("connected", false))
    }
    @Test fun expiredAccountShowsSafeErrorAndDoesNotReturnCachedPersonalData() = runBlocking {
        var expire = false
        val api = Api { op, _ -> when {
            expire -> throw SpotifyCatalogueException("AUTH_REQUIRED")
            op == "profile" -> JSONObject().put("name", "Listener")
            else -> home()
        } }
        val backend = SpotifyRecommendations(context, api); backend.verify(); backend.home(); expire = true
        assertTrue(runCatching { backend.collection(first.entry()) }.exceptionOrNull() is SpotifyCatalogueException)
        assertFalse(backend.state.value.connected)
        assertTrue(runCatching { backend.home() }.exceptionOrNull() is SpotifyCatalogueException)
        assertEquals(1, api.calls.count { it == "home" })
    }
    @Test fun browserAndNavigationStayOnHttpsSpotifyAndRejectUserinfoAndImpostors() {
        assertTrue(SpotifyWebRuntime.playerOrigin("https://open.spotify.com/"))
        assertTrue(SpotifyWebRuntime.navigationAllowed(Uri.parse("https://accounts.spotify.com/en/login")))
        for (url in listOf("http://open.spotify.com/", "https://open.spotify.com.attacker.test/", "https://user@open.spotify.com/", "https://open.spotify.com:444/", "file:///tmp/audio", "javascript:alert(1)")) {
            assertFalse(url, SpotifyWebRuntime.playerOrigin(url)); assertFalse(url, SpotifyWebRuntime.navigationAllowed(Uri.parse(url)))
        }
        assertFalse(SpotifyCatalogueException("cookie=PRIVATE").message!!.contains("PRIVATE"))
    }

    @Test fun aDoubtfulRecordingIsOnlyPlayedWhenNoSearchFindsBetter() = runBlocking {
        val song = first.copy(id = "X".repeat(22), title = "Afterimage")
        val doubtful = youtube.copy(id = "yt:CCCCCCCCCCC", title = "Afterimage (Some Subtitle)"); val longer = youtube.copy(id = "yt:DDDDDDDDDDD", title = "Afterimage", durationMs = song.durationMs * 6 / 5)
        suspend fun found(songs: List<Track>, videos: List<Track>) = SpotifyTrackMatcher(context, { songs }, videos = { videos }).also { context.getSharedPreferences("spotify_recording_matches_v1", Context.MODE_PRIVATE).edit().clear().commit() }.match(song)?.id
        assertEquals(youtube.id, found(listOf(longer, doubtful), listOf(youtube)))
        assertEquals(doubtful.id, found(listOf(longer, doubtful), emptyList()))
        assertEquals("the artist's own song in another length is better than silence", longer.id, found(listOf(longer), emptyList()))
        assertNull("but not a cover", found(listOf(longer.copy(title = "Afterimage (Cover)")), emptyList()))
        val failing = SpotifyTrackMatcher(context, { listOf(doubtful) }, videos = { throw SourceException("HTTP_403", "Refused") })
        assertEquals("a refused later search keeps what is known", doubtful.id, failing.match(song.copy(id = "W".repeat(22)))?.id)
    }
    @Test fun aRecordingYouTubeWillNotPlayIsReplacedByTheNextOneAndNotOfferedAgain() = runBlocking {
        val song = first.copy(id = "V".repeat(22)); var searches = 0
        val copies = listOf("E", "F", "G", "H").map { youtube.copy(id = "yt:" + it.repeat(11)) }
        val matcher = SpotifyTrackMatcher(context, { searches++; copies })
        val one = matcher.match(song)!!; assertEquals(copies[0].id, one.id)
        assertTrue(matcher.refuse(one)); val two = matcher.match(song)!!
        assertEquals(copies[1].id, two.id); assertEquals(two, matcher.match(song)); assertEquals(2, searches)
        assertTrue(matcher.refuse(two)); assertFalse("it stops looking after a few", matcher.refuse(matcher.match(song)!!))
        assertFalse("a song that was not matched has nothing to refuse", matcher.refuse(song.track()))
        matcher.accountChanged(); assertEquals("another account may play them", copies[0].id, matcher.match(song.copy(id = "U".repeat(22)))?.id)
    }
    @Test fun aSongThatAsksForASignInIsPassedOverButKeepsItsRecording() {
        fun problem(code: String) = java.io.IOException(labs.rtensor.music.data.SourceException(code, "message"))
        val songs = labs.rtensor.music.playback.UnplayableSongs
        assertTrue(songs.isAboutTheSong(problem("AUTH_REQUIRED"))); assertFalse(songs.isAboutTheRecording(problem("AUTH_REQUIRED")))
        assertTrue(songs.isAboutTheSong(problem("PLAYER_REJECTED"))); assertTrue(songs.isAboutTheRecording(problem("PLAYER_REJECTED")))
        for (code in listOf("NETWORK", "FORMAT_CHANGED")) assertFalse(songs.isAboutTheSong(problem(code)))
    }
    @Test fun aDoubtfulRecordingFoundWhileASearchFailedIsNotKept() = runBlocking {
        val song = first.copy(id = "T".repeat(22)); val cut = youtube.copy(durationMs = song.durationMs + 15_000); var offline = true
        val matcher = SpotifyTrackMatcher(context, { listOf(cut) }, videos = { if (offline) throw java.io.IOException("offline") else listOf(youtube.copy(id = "yt:" + "K".repeat(11))) })
        assertEquals(cut.id, matcher.match(song)?.id); offline = false
        assertEquals("yt:" + "K".repeat(11), matcher.match(song)?.id)
    }
}

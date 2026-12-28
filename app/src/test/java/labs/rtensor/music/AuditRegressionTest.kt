package labs.rtensor.music

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.ByteArrayDataSource
import androidx.media3.datasource.DataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.*
import labs.rtensor.music.data.*
import labs.rtensor.music.imports.*
import labs.rtensor.music.playback.*
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.After
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File
import java.util.TimeZone
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** One test per defect found by the December 2026 audit; each fails on the code as it was. */
@UnstableApi
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AuditRegressionTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val zone = TimeZone.getDefault()
    @After fun restoreZone() = TimeZone.setDefault(zone)

    private fun song(i: Int) = "%011d".format(i).let { Track("yt:$it", "S$i", "A$i", "https://www.youtube.com/watch?v=$it") }
    private fun item(t: Track) = MediaItem.Builder().setMediaId(t.id).setUri(t.url).setMediaMetadata(
        MediaMetadata.Builder().setExtras(Bundle().apply { putString("catalogue_track", t.json().toString()) }).build()).build()
    private fun files(vararg paths: String) = paths.associateWith { Uri.parse("content://t/" + Uri.encode(it)) }
    private fun found(reference: String, files: Map<String, Uri>) = LocalPlaylistFiles.find(reference, files)?.lastPathSegment

    // ---- downloads -------------------------------------------------------------------------

    private fun downloads(folder: String, requests: MutableList<String>, started: CountDownLatch): Pair<DownloadManager, DownloadStore> {
        val total = 6L * DownloadManager.CHUNK
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            requests += chain.request().url.queryParameter("id")!!; started.countDown(); Thread.sleep(60)
            val r = chain.request().url.queryParameter("range")!!.split('-').map(String::toLong)
            Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(200).message("OK")
                .body(ByteArray((r[1] - r[0] + 1).toInt()).toResponseBody("audio/webm".toMediaType())).build()
        }.build()
        val store = DownloadStore(File(context.filesDir, folder).apply { deleteRecursively() })
        return DownloadManager(store, { track, _, _ -> ResolvedAudio("https://r1.googlevideo.com/videoplayback?id=${track.title}", "audio/webm", emptyMap(), total) }, client) to store
    }

    @Test fun aCancelledDownloadStopsAskingForMore() {
        val requests = java.util.Collections.synchronizedList(mutableListOf<String>()); val started = CountDownLatch(2)
        val (manager, _) = downloads("audit-cancel", requests, started)
        manager.enqueue(listOf(song(1), song(2))); assertTrue(started.await(10, TimeUnit.SECONDS))
        manager.cancelAll(); Thread.sleep(200)
        val settled = requests.size; Thread.sleep(600)
        assertEquals("Cancelled downloads must not request further chunks", settled, requests.size)
    }

    @Test fun downloadingAgainAfterCancellingSavesTheSongOnce() {
        val requests = java.util.Collections.synchronizedList(mutableListOf<String>()); val started = CountDownLatch(1)
        val (manager, store) = downloads("audit-again", requests, started)
        val track = song(1)
        manager.enqueue(listOf(track)); assertTrue(started.await(10, TimeUnit.SECONDS))
        manager.cancel(track); manager.enqueue(listOf(track)); Thread.sleep(150); manager.enqueue(listOf(track))
        val end = System.currentTimeMillis() + 15_000
        while (!store.has(track) && manager.progress.value.failed.isEmpty() && System.currentTimeMillis() < end) Thread.sleep(20)
        assertEquals(emptyMap<String, String>(), manager.progress.value.failed)
        assertTrue("The song is saved", store.has(track))
    }

    @Test fun aRefusedDownloadMovesToAnotherRoute() {
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            val url = chain.request().url
            val (start, end) = url.queryParameter("range")!!.split('-').map(String::toLong)
            // The first two routes serve the first part and then refuse, as YouTube does.
            val code = if (start > 0 && url.queryParameter("route") != "WEB") 403 else 200
            Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(code).message("-")
                .body(ByteArray((end - start + 1).toInt()).toResponseBody("audio/webm".toMediaType())).build()
        }.build()
        val store = DownloadStore(File(context.filesDir, "audit-refused").apply { deleteRecursively() })
        val asked = java.util.Collections.synchronizedList(mutableListOf<Set<String>>())
        val manager = DownloadManager(store, { _, _, refused ->
            asked += refused
            val route = listOf("VISIONOS", "YTMUSIC", "WEB").first { it !in refused }
            ResolvedAudio("https://r1.googlevideo.com/videoplayback?route=$route", "audio/webm", emptyMap(), 2 * DownloadManager.CHUNK, route)
        }, client)
        val track = song(1)
        manager.enqueue(listOf(track))
        val end = System.currentTimeMillis() + 15_000
        while (!store.has(track) && manager.progress.value.failed.isEmpty() && System.currentTimeMillis() < end) Thread.sleep(20)
        assertTrue("The song is saved: ${manager.progress.value.failed}", store.has(track))
        assertEquals(listOf(emptySet(), setOf("VISIONOS"), setOf("VISIONOS", "YTMUSIC")), asked.toList())
    }

    @Test fun aDownloadRefusedOnEveryRouteAsksThemAllOnceMore() {
        val requests = java.util.concurrent.atomic.AtomicInteger()
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            val (start, end) = chain.request().url.queryParameter("range")!!.split('-').map(String::toLong)
            val code = if (requests.incrementAndGet() <= 2) 403 else 200
            Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(code).message("-")
                .body(ByteArray((end - start + 1).toInt()).toResponseBody("audio/webm".toMediaType())).build()
        }.build()
        val store = DownloadStore(File(context.filesDir, "audit-all-refused").apply { deleteRecursively() })
        val forced = java.util.Collections.synchronizedList(mutableListOf<Boolean>())
        val manager = DownloadManager(store, { _, forceProof, refused ->
            forced += forceProof
            val route = listOf("VISIONOS", "WEB").firstOrNull { it !in refused }
                ?: throw labs.rtensor.music.data.SourceException("MEDIA_REJECTED", "No route is left.")
            ResolvedAudio("https://r1.googlevideo.com/videoplayback?route=$route", "audio/webm", emptyMap(), DownloadManager.CHUNK, route)
        }, client)
        val track = song(1)
        manager.enqueue(listOf(track))
        val end = System.currentTimeMillis() + 15_000
        while (!store.has(track) && manager.progress.value.failed.isEmpty() && System.currentTimeMillis() < end) Thread.sleep(20)
        assertTrue("The song is saved: ${manager.progress.value.failed}", store.has(track))
        assertEquals("No forced check: it would leave routes out", listOf(false, false, false, false), forced.toList())
    }

    // ---- queue limit -----------------------------------------------------------------------

    @Test fun autoplayAndAddingContinuePastOneHundredPlayedSongs() {
        val player = ExoPlayer.Builder(context).setMediaSourceFactory(DefaultMediaSourceFactory(DataSource.Factory { ByteArrayDataSource(byteArrayOf()) })).build()
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined); var next = 1
        val radio = RadioQueue(player, scope, { true }, { _, _ -> List(50) { song(next++) } }, { it.map(::item) }, { _, _ -> })
        try {
            player.setMediaItem(item(song(0))); radio.request(force = true)
            var played = 1
            while (played < 180 && player.currentMediaItemIndex < player.mediaItemCount - 1) { player.seekTo(player.currentMediaItemIndex + 1, 0); played++; radio.followCurrent() }
            assertEquals("Autoplay keeps supplying songs", 180, played)
            assertTrue(player.mediaItemCount <= 100)
            val playing = player.currentMediaItem?.mediaId
            SongQueueActions.add(player, item(song(5000)), true)
            assertEquals(playing, player.currentMediaItem?.mediaId)
            assertEquals(song(5000).id, player.getMediaItemAt(player.currentMediaItemIndex + 1).mediaId)
            assertTrue(player.mediaItemCount <= 100)
        } finally { scope.cancel(); player.release() }
    }

    // ---- folder permission -----------------------------------------------------------------

    @Test fun clearingTheLosslessFolderKeepsAccessForSongsAddedFromIt() {
        val tree = Uri.parse("content://com.android.externalstorage.documents/tree/primary%3AMusic")
        val other = Uri.parse("content://com.android.externalstorage.documents/tree/primary%3AUnused")
        listOf(tree, other).forEach { context.contentResolver.takePersistableUriPermission(it, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
        LibraryStore(context).writeTracks("saved", listOf(Track("local:a", "Imported from folder", "Me", "$tree/document/primary%3AMusic%2Fa.flac", source = Source.LOCAL)))
        val masters = LocalMasters(context).apply {
            grantInUse = { folder -> LibraryStore(context).tracks("saved").any { it.source == Source.LOCAL && it.url.startsWith("$folder/document/") } }
        }
        masters.releaseGrant(tree.toString()); masters.releaseGrant(other.toString())
        assertEquals(listOf(tree), context.contentResolver.persistedUriPermissions.map { it.uri })
    }

    // ---- playlist files --------------------------------------------------------------------

    @Test fun percentSignsInFileNamesAreLiteral() {
        val names = listOf("100% Love.mp3", "50%25 off.mp3", "A%20B.mp3", "100%.mp3", "Plain.mp3", "Song #1.mp3")
        val all = files(*names.map { "Music/$it" }.toTypedArray())
        for (name in names) { assertEquals("Music/$name", found(name, all)); assertEquals("Music/$name", found("Music/$name", all)) }
        assertEquals("An encoded file:// reference is still decoded", "Music/A B.mp3", found("file:///Music/A%20B.mp3", files("Music/A B.mp3")))
    }

    @Test fun aNameInAPlaylistMeansTheFileBesideIt() {
        val all = files("Music/Album1/01 - Intro.mp3", "Music/Album2/01 - Intro.mp3", "Music/a.mp3", "Music/Old/Music/a.mp3")
        assertEquals("Music/Album1/01 - Intro.mp3", found(LocalPlaylistFiles.beside("Music/Album1/list.m3u", "01 - Intro.mp3", all.keys), all))
        assertEquals("Music/Album2/01 - Intro.mp3", found(LocalPlaylistFiles.beside("Music/Album2/list.m3u", "01 - Intro.mp3", all.keys), all))
        assertEquals("The exact path wins over a longer one ending with it", "Music/a.mp3", found("Music/a.mp3", all))
        assertNull("A name that is in two other folders stays ambiguous", found(LocalPlaylistFiles.beside("Music/list.m3u", "01 - Intro.mp3", all.keys), all))
    }

    // ---- history ---------------------------------------------------------------------------

    @Test fun historyDaysHaveDistinctKeysEvenWhenTheClockWasAhead() {
        val now = System.currentTimeMillis(); val day = ListeningHistory.DAY
        val days = ListeningHistory.days(listOf(PlayEvent(song(1), now + 5 * day, 60_000, false), PlayEvent(song(2), now - 2 * day, 60_000, false),
            PlayEvent(song(3), now + 12 * day, 60_000, false)), now)
        assertEquals(3, days.size); assertEquals(3, days.map { it.day }.distinct().size); assertEquals(3, days.map { it.label }.distinct().size)
    }

    @Test fun yesterdayIsTheCalendarDayBeforeAcrossAClockChange() {
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/London"))
        val format = java.text.SimpleDateFormat("yyyy-MM-dd HH:mm")
        for ((today, played) in listOf("2026-10-25 20:00" to "2026-10-24 20:00", "2026-10-26 20:00" to "2026-10-25 20:00", "2026-03-30 20:00" to "2026-03-29 20:00", "2026-03-29 20:00" to "2026-03-28 20:00"))
            assertEquals("$played seen on $today", listOf("Yesterday"), ListeningHistory.days(listOf(PlayEvent(song(1), format.parse(played)!!.time, 1, false)), format.parse(today)!!.time).map { it.label })
    }

    // ---- playlist documents ----------------------------------------------------------------

    @Test fun markupInsideOneXspfTitleDoesNotLoseThePlaylist() {
        val xspf = """<?xml version="1.0"?><playlist xmlns="http://xspf.org/ns/0/"><trackList>
            <track><title>A <b>B</b></title><creator>One</creator><location>a.mp3</location></track>
            <track><title>Second</title><creator>Two</creator><location>b.mp3</location></track></trackList></playlist>"""
        val songs = PlaylistDocuments.parse(xspf, "list.xspf").single().songs
        assertEquals(listOf("A B", "Second"), songs.map { it.title }); assertEquals(listOf("a.mp3", "b.mp3"), songs.map { it.location })
    }

    @Test fun aCsvWithAbsurdlyManyColumnsIsRefusedAndAWideOneIsQuick() {
        assertTrue(runCatching { PlaylistDocuments.parse("title," + ",".repeat(1_000_000) + "\nSong\n", "wide.csv") }.exceptionOrNull() is IllegalArgumentException)
        val header = (listOf("Track Name", "Artist Name") + List(250) { "c$it" }).joinToString(",")
        val body = (1..5000).joinToString("\n") { "Song $it,Artist $it" + ",".repeat(250) }
        val started = System.nanoTime()
        assertEquals(5000, PlaylistDocuments.parse("$header\n$body\n", "list.csv").single().songs.size)
        assertTrue("5,000 rows parse within a second", (System.nanoTime() - started) / 1_000_000 < 1000)
    }
}

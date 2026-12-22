package labs.rtensor.music

import labs.rtensor.music.data.PlayEvent
import labs.rtensor.music.data.Recap
import labs.rtensor.music.data.RecapPeriod
import labs.rtensor.music.data.Track
import labs.rtensor.music.ui.nounFor
import org.junit.Assert.assertEquals
import org.junit.Test

class RecapTest {
    private val now = 1_800_000_000_000L
    private val day = 24L * 60 * 60 * 1000
    private fun song(id: String, artist: String) = Track("yt:${id.repeat(11)}", "Song $id", artist, "https://www.youtube.com/watch?v=${id.repeat(11)}")
    private fun play(track: Track, daysAgo: Int, minutes: Int = 3, skipped: Boolean = false) =
        PlayEvent(track, now - daysAgo * day, minutes * 60_000L, skipped)

    @Test fun aCountOfOneTakesTheSingular() {
        assertEquals("minute", nounFor(1, "minute"))
        assertEquals("minutes", nounFor(0, "minute"))
        assertEquals("minutes", nounFor(2, "minute"))
        assertEquals("play", nounFor(1, "play"))
        assertEquals("artists", nounFor(21, "artist"))
    }

    @Test fun countsOnlyListenedSongsInsideThePeriodAndRanksThem() {
        val a = song("a", "Asha, Bela"); val b = song("b", "Bela"); val c = song("c", "Chitra")
        val events = listOf(play(a, 1), play(a, 2), play(b, 3, minutes = 10), play(c, 4, skipped = true), play(c, 40))
        val month = Recap.of(events, RecapPeriod.MONTH, now)
        assertEquals(16L, month.minutes); assertEquals(3, month.plays); assertEquals(2, month.songs); assertEquals(2, month.artists)
        assertEquals(listOf(a to 2, b to 1), month.topSongs)
        assertEquals(listOf("Bela" to 3, "Asha" to 2), month.topArtists)
        assertEquals(now - 3 * day, month.since)
        assertEquals(4, Recap.of(events, RecapPeriod.ALL, now).plays)
        assertEquals(0, Recap.of(emptyList(), RecapPeriod.WEEK, now).plays)
    }
}

package labs.rtensor.music.playback

import java.io.IOException
import labs.rtensor.music.data.ResolvedAudio
import labs.rtensor.music.data.SourceException
import labs.rtensor.music.playback.PlaybackRetry.Attempt.FRESH_AUDIO
import labs.rtensor.music.playback.PlaybackRetry.Attempt.FRESH_ROUTES
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PlaybackRetryTest {
    private val network = IOException("connection reset")
    private fun source(code: String) = IOException("YouTube audio resolution failed", SourceException(code, "no"))

    @Test fun `a song that stops is tried three times, the last with every route`() {
        val retry = PlaybackRetry()
        assertEquals(FRESH_AUDIO, retry.next("a", 59_000, 2000, network))
        assertEquals(FRESH_AUDIO, retry.next("a", 59_000, 2000, network))
        assertEquals(FRESH_ROUTES, retry.next("a", 59_000, 2000, network))
        assertNull(retry.next("a", 59_000, 2000, network))
    }

    @Test fun `playing a little and stopping again does not start the count over`() {
        val retry = PlaybackRetry()
        repeat(3) { retry.next("a", 59_000, 2000, network) }
        assertNull(retry.next("a", 70_000, 2000, network))
    }

    @Test fun `a failure much later, another song or a new choice starts the count over`() {
        val retry = PlaybackRetry()
        repeat(4) { retry.next("a", 59_000, 2000, network) }
        assertEquals(FRESH_AUDIO, retry.next("a", 89_000, 2000, network))
        repeat(3) { retry.next("a", 89_000, 2000, network) }
        assertEquals(FRESH_AUDIO, retry.next("b", 1_000, 2000, network))
        repeat(3) { retry.next("b", 1_000, 2000, network) }
        retry.reset()
        assertEquals(FRESH_AUDIO, retry.next("b", 1_000, 2000, network))
    }

    @Test fun `only loading errors are retried`() {
        for (code in listOf(1000, 2005, 2006, 2007, 3001, 4003, 5001)) assertNull(PlaybackRetry().next("a", 59_000, code, network))
        assertEquals(FRESH_AUDIO, PlaybackRetry().next("a", 59_000, 2004, network))
    }

    @Test fun `a refusal is retried part way through a song but not at its start`() {
        for (code in listOf("PLAYER_REJECTED", "FORMAT_UNAVAILABLE", "MEDIA_REJECTED", "VERIFICATION_REQUIRED")) {
            assertEquals(code, FRESH_AUDIO, PlaybackRetry().next("a", 59_000, 2000, source(code)))
            assertNull(code, PlaybackRetry().next("a", 0, 2000, source(code)))
        }
        assertEquals(FRESH_AUDIO, PlaybackRetry().next("a", 0, 2000, source("TIMEOUT")))
    }

    @Test fun `a sign-in or a missing match is left alone`() {
        for (code in listOf("AUTH_REQUIRED", "SPOTIFY_MATCH", "LINK", "WEBVIEW_MISSING"))
            assertNull(code, PlaybackRetry().next("a", 59_000, 2000, source(code)))
    }

    @Test fun `forgetting the format keeps the refused routes`() {
        val paths = PlaybackPaths()
        paths.record("a", "WEB")
        paths.rejectCurrent("a")
        paths.rememberFormat("a", ResolvedAudio("https://example.com", "audio/webm", emptyMap()))
        paths.forgetFormat("a")
        assertNull(paths.format("a"))
        assertTrue("WEB" in paths.rejected("a"))
    }
}

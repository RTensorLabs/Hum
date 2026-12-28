package labs.rtensor.music

import labs.rtensor.music.data.ArtworkUrl
import labs.rtensor.music.data.Source
import labs.rtensor.music.data.Track
import org.junit.Assert.assertEquals
import org.junit.Test

class TrackCoverTest {
    @Test fun savedSongWithoutAPictureUsesItsYouTubeFrame() {
        val saved = Track("yt:abcdefghijk", "Song", "Artist", "https://www.youtube.com/watch?v=abcdefghijk")
        assertEquals("https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg", saved.cover)
        assertEquals("https://example.test/a.jpg", saved.copy(artwork = "https://example.test/a.jpg").cover)
        assertEquals("", saved.copy(source = Source.LOCAL).cover)
        assertEquals("", saved.copy(id = "spotify:0123456789012345678901").cover)
    }

    @Test fun aYouTubeFrameIsNeverSwappedForOneWithBlackBars() {
        val frame = "https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg"
        assertEquals("https://i.ytimg.com/vi/abcdefghijk/maxresdefault.jpg", ArtworkUrl.sized(frame, 544))
        assertEquals(frame, ArtworkUrl.sized(frame, 144))
        assertEquals(frame, ArtworkUrl.safe(frame))
    }
}

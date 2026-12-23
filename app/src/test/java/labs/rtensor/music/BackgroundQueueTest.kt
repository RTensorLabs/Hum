package labs.rtensor.music

import android.content.ComponentName
import android.content.Intent
import android.os.Looper
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.MediaController
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionToken
import androidx.test.core.app.ApplicationProvider
import labs.rtensor.music.data.LibraryStore
import labs.rtensor.music.data.PlaybackRoute
import labs.rtensor.music.data.Track
import labs.rtensor.music.playback.MusicPlaybackService
import labs.rtensor.music.playback.PlayableItems
import labs.rtensor.music.playback.QueueKeeper
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowBinder

/** The app is swiped away while a list longer than the player's queue plays: the real service plays it to its end. */
@UnstableApi
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class BackgroundQueueTest {
    private val app: android.app.Application = ApplicationProvider.getApplicationContext()
    private val component = ComponentName(app, MusicPlaybackService::class.java)
    private val service = Robolectric.buildService(MusicPlaybackService::class.java)
    private fun song(n: Int) = "%011d".format(n).let { Track("yt:$it", "Song $n", "Artist", "https://music.youtube.com/watch?v=$it") }
    private fun until(what: String, done: () -> Boolean) {
        val end = System.currentTimeMillis() + 10_000
        while (!done()) { check(System.currentTimeMillis() < end) { "Timed out: $what" }; shadowOf(Looper.getMainLooper()).idle(); Thread.sleep(2) }
    }

    @After fun stop() { service.destroy(); ShadowBinder.reset() }

    @Test fun aLongListPlaysToItsEndAfterTheAppIsClosed() {
        LibraryStore(app).autoplay = false
        service.create()
        shadowOf(app).setComponentNameAndServiceForBindService(component, service.get().onBind(Intent("androidx.media3.session.MediaLibraryService").setComponent(component)))
        val connecting = MediaController.Builder(app, SessionToken(app, component)).buildAsync()
        until("the app connects") { connecting.isDone }
        val controller = connecting.get()
        val player = service.get().onGetSession(MediaSession.ControllerInfo.createTestOnlyControllerInfo(app.packageName, 1, android.os.Process.myUid(), 1, 1, true, android.os.Bundle.EMPTY))!!.player

        val list = (0 until 250).map(::song)
        val items = list.take(100).map { PlayableItems.build(it, PlaybackRoute.choose(it, emptyList())) }
        QueueKeeper.expect(items, list.drop(100)); controller.setMediaItems(items, 0, 0)
        until("the songs reach the player") { player.mediaItemCount == 100 }
        controller.release(); shadowOf(Looper.getMainLooper()).idle() // The app is gone.

        val heard = mutableListOf(player.currentMediaItem!!.mediaId)
        while (player.hasNextMediaItem() && heard.size < 300) {
            player.seekToNextMediaItem(); shadowOf(Looper.getMainLooper()).idle()
            heard += player.currentMediaItem!!.mediaId
            assertTrue(player.mediaItemCount <= 100)
        }
        assertEquals(list.map { it.id }, heard)
        assertEquals(Player.REPEAT_MODE_OFF, player.repeatMode)
    }
}

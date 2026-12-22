package labs.rtensor.music

import android.content.ComponentName
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.os.Looper
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.MediaBrowser
import androidx.media3.session.SessionToken
import androidx.test.core.app.ApplicationProvider
import com.google.common.util.concurrent.ListenableFuture
import labs.rtensor.music.playback.MusicPlaybackService
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowBinder

/**
 * The playback service is exported for Android Auto. A controller states its own package name when
 * it connects, so another app can claim to be Music; only the calling UID is set by the system.
 */
@UnstableApi
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class MediaServiceImpersonationTest {
    private val app: android.app.Application = ApplicationProvider.getApplicationContext()
    private val component = ComponentName(app, MusicPlaybackService::class.java)

    /** What another app would do: a Context that lies about its package name. */
    private class Claiming(base: Context, private val claimed: String) : ContextWrapper(base) {
        override fun getPackageName() = claimed
        override fun getApplicationContext(): Context = this
    }

    private fun connects(callerUid: Int, claimedPackage: String): Boolean {
        ShadowBinder.setCallingUid(callerUid)
        val future: ListenableFuture<MediaBrowser> =
            MediaBrowser.Builder(Claiming(app, claimedPackage), SessionToken(app, component)).buildAsync()
        val end = System.currentTimeMillis() + 10_000
        while (!future.isDone && System.currentTimeMillis() < end) { shadowOf(Looper.getMainLooper()).idle(); Thread.sleep(2) }
        check(future.isDone) { "The connection neither succeeded nor was refused." }
        return runCatching { future.get().release() }.isSuccess
    }

    private var running: org.robolectric.android.controller.ServiceController<MusicPlaybackService>? = null

    private fun bind() {
        val service = Robolectric.buildService(MusicPlaybackService::class.java).create().also { running = it }.get()
        val binder = service.onBind(Intent("androidx.media3.session.MediaLibraryService").setComponent(component))
        shadowOf(app).setComponentNameAndServiceForBindService(component, binder)
    }

    @After fun reset() { ShadowBinder.reset(); running?.destroy(); running = null }

    @Test fun anotherAppClaimingMusicsPackageNameIsRefused() {
        bind()
        val other = android.os.Process.myUid() + 777
        assertFalse(connects(other, "com.example.other"))
        assertFalse("Another app's UID with Music's package name must not connect", connects(other, app.packageName))
    }

    @Test fun musicsOwnControllerStillConnects() {
        bind()
        assertTrue(connects(android.os.Process.myUid(), app.packageName))
    }
}

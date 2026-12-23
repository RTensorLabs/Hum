package labs.rtensor.music.playback

import androidx.media3.common.MediaItem
import androidx.media3.common.util.UnstableApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import labs.rtensor.music.data.Track

/**
 * The app screen's way to the [RadioQueue] of [MusicPlaybackService], which runs in the same process and outlives the screen.
 * Everything here is called on the main thread; without a running player there is no queue to keep, and nothing happens.
 */
@UnstableApi
internal object QueueKeeper {
    data class Status(val loading: Boolean = false, val error: String? = null)
    private val mutable = MutableStateFlow(Status())
    /** Whether recommendations are on their way, or why there are none. */
    val status = mutable.asStateFlow()
    private var queue: RadioQueue? = null

    fun started(queue: RadioQueue) { this.queue = queue; mutable.value = Status() }
    fun stopped(queue: RadioQueue?) { if (this.queue === queue) { this.queue = null; mutable.value = Status() } }
    fun report(loading: Boolean, error: String?) { mutable.value = Status(loading, error) }

    /** Call before giving [items] to the player; [rest] is what is left of a list that did not fit. */
    fun expect(items: List<MediaItem>, rest: List<Track>) { queue?.expect(items, rest) }
    fun request() { queue?.request() }
    fun retry() { queue?.retry() }
    fun reset() { queue?.reset() }
    fun changeProvider() { queue?.changeProvider() }
}

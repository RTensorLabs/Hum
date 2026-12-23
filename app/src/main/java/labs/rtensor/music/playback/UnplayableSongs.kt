package labs.rtensor.music.playback

import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import labs.rtensor.music.data.SourceException

/**
 * One song nobody can play must not end the queue. A song the queue moved on to by itself (or with Next) is passed over
 * when the problem is that song: YouTube has no matching recording, or refuses it. A song the listener picked keeps its
 * error on screen, and so does any problem the next song would have too, such as no connection.
 */
internal class UnplayableSongs(private val player: Player) : Player.Listener {
    private var movedOn = false
    private var skipped = 0

    override fun onPositionDiscontinuity(oldPosition: Player.PositionInfo, newPosition: Player.PositionInfo, reason: Int) {
        if (oldPosition.mediaItemIndex == newPosition.mediaItemIndex) return
        movedOn = when (reason) {
            Player.DISCONTINUITY_REASON_AUTO_TRANSITION -> true
            Player.DISCONTINUITY_REASON_SEEK, Player.DISCONTINUITY_REASON_SEEK_ADJUSTMENT -> player.currentTimeline.let {
                oldPosition.mediaItemIndex < it.windowCount && newPosition.mediaItemIndex ==
                    it.getNextWindowIndex(oldPosition.mediaItemIndex, Player.REPEAT_MODE_OFF, player.shuffleModeEnabled)
            }
            else -> false
        }
    }
    override fun onIsPlayingChanged(isPlaying: Boolean) { if (isPlaying) skipped = 0 }

    fun skip(error: Throwable): Boolean {
        if (!movedOn || !isAboutTheSong(error) || skipped >= MOST_IN_A_ROW || !player.hasNextMediaItem() ||
            player.repeatMode == Player.REPEAT_MODE_ONE) return false
        skipped++
        mutable.value = Skipped(player.currentMediaItem?.mediaMetadata?.title?.toString().orEmpty(), System.nanoTime())
        player.seekToNextMediaItem()
        player.prepare()
        return true
    }

    data class Skipped(val title: String, val at: Long)
    companion object {
        /** Enough for a few gaps in a playlist; more in a row means something else is wrong. */
        const val MOST_IN_A_ROW = 5
        /** Another recording could still play; no connection, sign-in or time limit is behind it. */
        fun isAboutTheSong(error: Throwable) = generateSequence(error) { it.cause }.filterIsInstance<SourceException>().firstOrNull()?.code in SONG_PROBLEMS
        private val SONG_PROBLEMS = setOf("SPOTIFY_MATCH", "PLAYER_REJECTED", "AUTH_REQUIRED", "NO_AUDIO", "FORMAT_UNAVAILABLE",
            "LIVE_UNSUPPORTED", "VIDEO_MISMATCH")
        private val mutable = MutableStateFlow<Skipped?>(null)
        val last = mutable.asStateFlow()
    }
}

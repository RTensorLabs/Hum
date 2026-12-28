package labs.rtensor.music.playback

import labs.rtensor.music.data.SourceException

/**
 * Whether a YouTube song that stopped on a loading error should be started again, as tapping Retry would.
 * Every attempt drops the audio link and the saved audio. The last one also tries the routes that were refused before.
 */
internal class PlaybackRetry {
    enum class Attempt { FRESH_AUDIO, FRESH_ROUTES }

    private var key: String? = null
    private var failedAt = 0L
    private var attempts = 0

    /** Another song was chosen, or the queue moved on. */
    fun reset() { key = null; attempts = 0 }

    fun next(key: String, positionMs: Long, errorCode: Int, error: Throwable): Attempt? {
        // 2xxx are loading errors. Decoding and output errors would only happen again.
        if (errorCode / 1000 != 2 || errorCode in LOCAL_PROBLEMS) return null
        val code = generateSequence(error) { it.cause }.filterIsInstance<SourceException>().firstOrNull()?.code
        if (code in NEVER) return null
        // Before the first note a refused song is skipped as usual. Part way through it, it can mean one route ran out.
        if (positionMs == 0L && UnplayableSongs.isAboutTheSong(error)) return null
        // A failure well past the last one is a new problem. Playing for a moment and stopping at the same place is not.
        if (key != this.key || positionMs >= failedAt + PROGRESS_MS) attempts = 0
        this.key = key; failedAt = positionMs
        if (attempts >= MOST) return null
        return if (++attempts < MOST) Attempt.FRESH_AUDIO else Attempt.FRESH_ROUTES
    }

    companion object {
        const val MOST = 3
        const val PROGRESS_MS = 30_000L
        private val NEVER = setOf("AUTH_REQUIRED", "SPOTIFY_MATCH", "LINK", "WEBVIEW_MISSING")
        /** A missing file, a missing permission, or a plain-HTTP link. */
        private val LOCAL_PROBLEMS = setOf(2005, 2006, 2007)
    }
}

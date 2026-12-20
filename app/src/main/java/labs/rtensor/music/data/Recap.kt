package labs.rtensor.music.data

import java.util.Calendar

/** The stretch of history a recap covers. */
enum class RecapPeriod(val label: String) {
    WEEK("7 days"), MONTH("30 days"), YEAR("This year"), ALL("All time");

    /** The earliest play that belongs to this period. */
    fun from(now: Long): Long = when (this) {
        WEEK -> now - 7 * ListeningHistory.DAY
        MONTH -> now - 30 * ListeningHistory.DAY
        YEAR -> Calendar.getInstance().apply {
            timeInMillis = now; set(Calendar.DAY_OF_YEAR, 1); set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
        }.timeInMillis
        ALL -> 0L
    }
}

/** What someone listened to, worked out on the phone from its own history. Skipped plays don't count. */
data class Recap(val minutes: Long, val plays: Int, val songs: Int, val artists: Int,
    val topSongs: List<Pair<Track, Int>>, val topArtists: List<Pair<String, Int>>, val since: Long) {
    companion object {
        fun of(events: List<PlayEvent>, period: RecapPeriod, now: Long = System.currentTimeMillis()): Recap {
            val from = period.from(now)
            val counted = events.filter { !it.skipped && it.startedAt >= from }
            val songs = counted.groupBy { it.track.libraryKey() }.values
            val artists = counted.flatMap { event -> ListeningHistory.artists(event.track.artist).map { it to event } }
                .groupBy({ it.first }, { it.second })
            // Most played first; a tie goes to the one heard for longer.
            fun rank(plays: List<PlayEvent>) = plays.size * 1_000_000_000L + plays.sumOf { it.listenedMs }
            return Recap(
                minutes = counted.sumOf { it.listenedMs } / 60_000,
                plays = counted.size,
                songs = songs.size,
                artists = artists.size,
                topSongs = songs.sortedByDescending(::rank).take(5).map { it.first().track to it.size },
                topArtists = artists.entries.sortedByDescending { rank(it.value) }.take(5).map { it.key to it.value.size },
                since = counted.minOfOrNull { it.startedAt } ?: 0L,
            )
        }
    }
}

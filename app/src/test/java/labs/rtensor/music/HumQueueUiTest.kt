package labs.rtensor.music

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import labs.rtensor.music.data.Track
import labs.rtensor.music.ui.MusicApp
import labs.rtensor.music.ui.SongActionCallbacks
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Hum's player: the Up next card, the queue's gestures, and Shuffle and Repeat. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w411dp-h891dp-xhdpi")
class HumQueueUiTest {
    @get:Rule val compose = createComposeRule()
    private val songs = listOf("One", "Two", "Three", "Four").map {
        Track("yt:${it.padEnd(11, 'x')}", it, "Artist $it", "https://www.youtube.com/watch?v=${it.padEnd(11, 'x')}", durationMs = 200_000)
    }
    private val calls = mutableListOf<String>()
    private val actions = SongActionCallbacks(
        removeQueued = { index, track -> calls += "remove $index ${track.title}" },
        moveQueued = { from, to, track -> calls += "move $from $to ${track.title}" },
        shuffleQueue = { calls += "shuffle" }, cycleRepeat = { calls += "repeat" },
    )

    private fun player() {
        compose.setContent {
            MusicApp(MusicState(current = songs[0], queue = songs, queueIndex = 0, durationMs = 200_000, reducedMotion = true),
                initialPage = "now", songActions = actions)
        }
    }

    @Test fun theCardNamesTheNextSongAndTheTransportOffersShuffleAndRepeat() {
        player()
        compose.onNodeWithText("Up next · 3").assertIsDisplayed()
        compose.onNodeWithText("Two").assertIsDisplayed()
        compose.onNodeWithContentDescription("Shuffle up next").performClick()
        compose.onNodeWithContentDescription("Repeat off").performClick()
        compose.runOnIdle { assertEquals(listOf("shuffle", "repeat"), calls) }
    }

    @Test fun rowsMoveWithTheHandleAndLeaveOnASwipe() {
        player()
        compose.onNodeWithText("Up next · 3").performClick()
        // The accessibility actions do what a drag does.
        val actions = compose.onNodeWithContentDescription("Reorder Three").fetchSemanticsNode().config[SemanticsActions.CustomActions]
        compose.runOnIdle { actions.first { it.label == "Move up" }.action() }
        compose.runOnIdle { assertEquals(listOf("move 2 1 Three"), calls) }
        calls.clear()
        compose.onNodeWithText("Four").performTouchInput { swipeLeft(startX = right, endX = -right * 3) }
        compose.waitForIdle()
        compose.runOnIdle { assertEquals("remove 3 Four", calls.first()) }
        compose.onNodeWithContentDescription("Close Up next").performClick()
        compose.onNodeWithText("Up next · 3").assertIsDisplayed()
    }

    @Test fun aSongMovedToTheFrontOfALongQueueStaysInView() {
        val long = (0..30).map { Track("yt:${"n$it".padEnd(11, 'x')}", "Number $it", "Artist", "https://www.youtube.com/watch?v=${"n$it".padEnd(11, 'x')}") }
        var state by mutableStateOf(MusicState(current = long[0], queue = long, queueIndex = 0, reducedMotion = true))
        compose.setContent {
            MusicApp(state, initialPage = "now", songActions = SongActionCallbacks(moveQueued = { from, to, _ ->
                state = state.copy(queue = state.queue.toMutableList().apply { add(to, removeAt(from)) })
            }))
        }
        compose.onNodeWithText("Up next · 30").performClick()
        val actions = compose.onNodeWithContentDescription("Reorder Number 2").fetchSemanticsNode().config[SemanticsActions.CustomActions]
        compose.runOnIdle { actions.first { it.label == "Move up" }.action() }
        compose.onNodeWithContentDescription("Reorder Number 2").assertIsDisplayed()
    }

    @Test fun draggingAHandleDownMovesTheSongThere() {
        player()
        compose.onNodeWithText("Up next · 3").performClick()
        compose.onNodeWithContentDescription("Reorder Two").performTouchInput {
            down(center)
            repeat(10) { moveBy(androidx.compose.ui.geometry.Offset(0f, height * .3f)) }
            up()
        }
        compose.runOnIdle { assertEquals(listOf("move 1 3 Two"), calls) }
    }
}

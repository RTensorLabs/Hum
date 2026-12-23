package labs.rtensor.music

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.height
import androidx.compose.ui.unit.width
import labs.rtensor.music.data.Track
import labs.rtensor.music.ui.MusicApp
import labs.rtensor.music.ui.humShowsUpNextCard
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Hum's player on short screens: the Up next card keeps its full height and the cover gives way.
 * There are no system bars here, so each window is the phone's height less about 60-74dp for them.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w360dp-h581dp-mdpi")
class ShortScreenPlayerUiTest {
    @get:Rule val compose = createComposeRule()
    private val songs = listOf("Sitaare (From \"Ikkis\")", "Two", "Three", "Four").mapIndexed { i, title ->
        Track("yt:${"s$i".padEnd(11, 'x')}", title, "Artist $i", "https://www.youtube.com/watch?v=${"s$i".padEnd(11, 'x')}", durationMs = 200_000)
    }

    private fun player(fontScale: Float = 1f) {
        compose.setContent {
            CompositionLocalProvider(LocalDensity provides Density(1f, fontScale)) {
                MusicApp(MusicState(current = songs[0], queue = songs, queueIndex = 0, durationMs = 200_000, reducedMotion = true), initialPage = "now")
            }
        }
    }

    private val cover = SemanticsMatcher("the big cover") { node ->
        node.config.getOrNull(SemanticsActions.CustomActions)?.any { it.label == "Show queue" } == true
    }
    private fun bounds(node: SemanticsNodeInteraction) = node.getUnclippedBoundsInRoot()

    private fun assertEverythingFits(windowHeight: Int) {
        val art = bounds(compose.onNode(cover))
        val card = bounds(compose.onNodeWithText("Up next · 3"))
        val play = bounds(compose.onNodeWithContentDescription("Play"))
        println("window $windowHeight: cover ${art.width} x ${art.height}, play ${play.top}..${play.bottom}, card ${card.top}..${card.bottom}")
        assertTrue("card height ${card.height}", card.height >= 72.dp)
        assertTrue("card ends on screen: ${card.bottom}", card.bottom <= windowHeight.dp)
        assertTrue("play clears the card", play.bottom <= card.top)
        assertTrue("cover is square", kotlin.math.abs(art.width.value - art.height.value) < 1f)
        assertTrue("cover still shows: ${art.height}", art.height >= 72.dp)
    }

    @Test fun aSmallPhoneKeepsTheWholeCard() {
        player()
        assertEverythingFits(581)
    }

    @Test fun aSmallPhoneWithLargerTextKeepsTheWholeCard() {
        player(fontScale = 1.3f)
        assertEverythingFits(581)
    }

    @Test @Config(qualifiers = "w360dp-h666dp-mdpi")
    fun aShortPhoneKeepsTheWholeCard() {
        player()
        assertEverythingFits(666)
    }

    @Test @Config(qualifiers = "w360dp-h726dp-mdpi")
    fun aMediumPhoneKeepsTheWholeCard() {
        player()
        assertEverythingFits(726)
    }

    @Test @Config(qualifiers = "w411dp-h891dp-mdpi")
    fun aTallPhoneKeepsItsFullSizeCover() {
        player()
        assertEverythingFits(891)
        // The cover takes the full width between the margins when the height allows it.
        assertEquals(411f - 40f, bounds(compose.onNode(cover)).width.value, 1f)
    }

    /** The shape of a 20:9 phone without a navigation bar, where one hole used to open under the title. */
    @Test @Config(qualifiers = "w390dp-h853dp-mdpi")
    fun aLongPhoneSharesItsSpareHeight() {
        player()
        assertEverythingFits(853)
        val artist = bounds(compose.onNodeWithText("Artist 0")); val card = bounds(compose.onNodeWithText("Up next · 3"))
        val seek = bounds(compose.onNode(hasProgressBarRangeInfo(androidx.compose.ui.semantics.ProgressBarRangeInfo.Indeterminate).not() and SemanticsMatcher.keyIsDefined(SemanticsProperties.ProgressBarRangeInfo)))
        val under = 853f - card.bottom.value; val middle = (seek.top - artist.bottom).value
        println("long phone: gap under the title $middle, under the card $under")
        assertTrue("room under the card: $under", under >= 20f)
        assertTrue("no hole under the title: $middle", middle <= 72f)
    }

    @Test @Config(qualifiers = "w640dp-h360dp-land-mdpi")
    fun aPhoneOnItsSideDropsTheCardAndKeepsTheControls() {
        player()
        compose.onNodeWithText("Up next · 3").assertDoesNotExist()
        compose.onNodeWithContentDescription("Play").assertIsDisplayed()
    }

    @Test fun theCardGoesOnlyWhenThereIsNoRoomForIt() {
        assertTrue(humShowsUpNextCard(525.dp, 1f))
        assertTrue(humShowsUpNextCard(525.dp, 1.3f))
        assertFalse(humShowsUpNextCard(525.dp, 2f))
        assertTrue(humShowsUpNextCard(458.dp, 1f))
        assertFalse(humShowsUpNextCard(457.dp, 1f))
        assertFalse(humShowsUpNextCard(280.dp, 1f))
    }
}

package labs.rtensor.music

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import labs.rtensor.music.data.PaletteChoice
import labs.rtensor.music.data.Track
import labs.rtensor.music.ui.MusicApp
import labs.rtensor.music.ui.humLook
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.math.abs

/** The colour at the top of Hum's player runs behind the top bar, in the chosen palette. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w390dp-h844dp-mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PlayerWashUiTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    private fun snapshot(): Bitmap {
        compose.waitForIdle()
        var image: Bitmap? = null
        compose.runOnIdle {
            val view = compose.activity.window.decorView
            image = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { view.draw(Canvas(it)) }
        }
        return image!!
    }
    private fun assertColour(what: String, expected: Int, actual: Int) = assertTrue(
        "$what: expected ${Integer.toHexString(expected)}, was ${Integer.toHexString(actual)}",
        listOf(16, 8, 0).all { abs((expected shr it and 0xFF) - (actual shr it and 0xFF)) <= 3 })

    @Test fun theWashHasNoSeamUnderTheTopBarInAnyPalette() {
        val track = Track("yt:aaaaaaaaaaa", "Song", "Artist", "https://www.youtube.com/watch?v=aaaaaaaaaaa", durationMs = 200_000)
        val state = mutableStateOf(MusicState(current = track, durationMs = 200_000, reducedMotion = true))
        compose.setContent { MusicApp(state.value, initialPage = "now") }
        for (palette in PaletteChoice.entries) for (theme in listOf("light", "dark")) {
            compose.runOnIdle { state.value = state.value.copy(palette = palette, theme = theme) }
            compose.mainClock.advanceTimeBy(600)
            val image = snapshot()
            val wash = humLook(theme == "dark", palette).wash.toArgb()
            val label = "${palette.wire} $theme"
            // The bar is 56dp tall with no status bar; the left edge is clear of its button.
            assertColour("$label top of the bar", wash, image.getPixel(3, 3))
            assertColour("$label across the bar's lower edge", image.getPixel(3, 53), image.getPixel(3, 59))
            image.recycle()
        }
    }
}

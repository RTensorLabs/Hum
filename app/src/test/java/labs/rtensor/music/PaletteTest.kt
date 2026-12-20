package labs.rtensor.music

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import labs.rtensor.music.data.AccentChoice
import labs.rtensor.music.data.LibraryStore
import labs.rtensor.music.data.PaletteChoice
import labs.rtensor.music.ui.MinMarkContrast
import labs.rtensor.music.ui.MinTextContrast
import labs.rtensor.music.ui.colours
import labs.rtensor.music.ui.contrastRatio
import labs.rtensor.music.ui.humAccent
import labs.rtensor.music.ui.humLook
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The nine palettes shared with Hum for Mac: readable in both modes, and saved as chosen. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class PaletteTest {
    private val macAccents = listOf(AccentChoice.AUTO, AccentChoice.SIGNAL, AccentChoice.BLUE, AccentChoice.MINT, AccentChoice.AMBER, AccentChoice.ACID_GREEN)

    @Test fun everyPaletteIsReadableInBothModes() {
        for (palette in PaletteChoice.entries) for (dark in listOf(true, false)) {
            val colours = palette.colours(dark)
            val look = humLook(dark, palette)
            val label = "${palette.wire} ${if (dark) "dark" else "light"}"
            for (ground in listOf(look.background, look.panel)) {
                assertTrue("$label text", contrastRatio(look.text, ground) >= MinTextContrast)
                assertTrue("$label muted", contrastRatio(look.muted, ground) >= MinTextContrast)
            }
            assertTrue("$label dock text", contrastRatio(look.stageMuted, look.stage) >= MinTextContrast)
            assertTrue("$label text on its accent", contrastRatio(colours.accentInk, colours.accent) >= MinTextContrast)
            for (accent in macAccents) {
                val mark = humAccent(accent, dark, palette = palette)
                assertTrue("$label ${accent.wire} mark", contrastRatio(mark, look.background) >= MinMarkContrast)
            }
        }
    }

    @Test fun aBerrySavedBeforePalettesFollowsThePaletteUntilBerryIsChosenAgain() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val prefs = context.getSharedPreferences("music_library", Context.MODE_PRIVATE)
        val store = LibraryStore(context)
        prefs.edit().clear().putString("accent", "signal").commit()
        assertEquals(AccentChoice.AUTO, store.accent)
        store.palette = PaletteChoice.TIDEWATER
        assertEquals(PaletteChoice.TIDEWATER, store.palette)
        assertEquals(AccentChoice.AUTO, store.accent)
        store.accent = AccentChoice.SIGNAL
        assertEquals(AccentChoice.SIGNAL, store.accent)
    }

    @Test fun anotherSavedAccentSurvivesChoosingAPalette() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val prefs = context.getSharedPreferences("music_library", Context.MODE_PRIVATE)
        prefs.edit().clear().putString("accent", "moss").commit()
        val store = LibraryStore(context)
        store.palette = PaletteChoice.CLAY
        assertEquals(AccentChoice.MOSS, store.accent)
    }
}

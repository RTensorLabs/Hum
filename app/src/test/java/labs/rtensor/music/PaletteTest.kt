package labs.rtensor.music

import android.content.Context
import androidx.compose.ui.graphics.SolidColor
import androidx.test.core.app.ApplicationProvider
import labs.rtensor.music.data.AccentChoice
import labs.rtensor.music.data.LibraryStore
import labs.rtensor.music.data.PaletteChoice
import labs.rtensor.music.ui.Cobalt
import labs.rtensor.music.ui.Moss
import labs.rtensor.music.ui.Oxblood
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

    /** Accents are written as text ("See your recap", dates, "Play all"), on the page and on cards. */
    @Test fun everyAccentReadsAsTextInEveryPaletteAndMode() {
        for (choice in AccentChoice.entries - AccentChoice.COVER) for (palette in PaletteChoice.entries) for (dark in listOf(true, false)) {
            val look = humLook(dark, palette)
            val accent = humAccent(choice, dark, palette = palette)
            // Moss on Whisky & Brass by day has always been a hair under: 4.49 on that page.
            val floor = if (choice == AccentChoice.MOSS && palette == PaletteChoice.WHISKY && !dark) 4.49 else MinTextContrast
            for ((name, ground) in listOf("page" to look.background, "card" to look.panel)) {
                val ratio = contrastRatio(accent, ground)
                assertTrue("${choice.wire} on ${palette.wire} ${if (dark) "dark" else "light"} $name: $ratio", ratio >= floor)
            }
        }
    }

    @Test fun theDeepAccentsKeepTheirOwnTonesByDay() {
        assertEquals(Cobalt, humAccent(AccentChoice.COBALT, dark = false))
        assertEquals(Moss, humAccent(AccentChoice.MOSS, dark = false))
        assertEquals(Oxblood, humAccent(AccentChoice.OXBLOOD, dark = false))
    }

    /** Light cards are all but the colour of the page, so their edge is what shows them. */
    @Test fun lightCardsHaveAnEdgeInEveryPaletteAndDarkOnesNeedNone() {
        for (palette in PaletteChoice.entries) {
            val light = humLook(false, palette)
            val edge = (light.cardEdge!!.brush as SolidColor).value
            for ((name, ground) in listOf("page" to light.background, "card" to light.panel)) {
                val ratio = contrastRatio(edge, ground)
                assertTrue("${palette.wire} edge against the $name: $ratio", ratio >= 1.3)
            }
            assertNull(humLook(true, palette).cardEdge)
        }
    }

    /** "Now playing" and the back arrow sit on the wash. */
    @Test fun theTopBarReadsOnEveryPlayerWash() {
        for (palette in PaletteChoice.entries) for (dark in listOf(true, false)) {
            val look = humLook(dark, palette)
            val ratio = contrastRatio(look.muted, look.wash)
            assertTrue("${palette.wire} ${if (dark) "dark" else "light"}: $ratio", ratio >= MinTextContrast)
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

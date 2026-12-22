package labs.rtensor.music.ui

import androidx.compose.ui.graphics.Color
import labs.rtensor.music.data.PaletteChoice

/**
 * One palette in one mode. [canvas] is the page, [frame] the dock, [panel] a lifted card, [raise]
 * a stronger lift used in previews; [ink] and [muted] are text; [accent] is the palette's own
 * accent and [accentInk] what is written on it. [wash] is the colour at the top of the player.
 */
internal data class PaletteColours(val canvas: Color, val frame: Color, val panel: Color, val raise: Color,
    val ink: Color, val muted: Color, val accent: Color, val accentInk: Color, val wash: Color)

/** The values of macOS/Sources/Providers.js on the mac branch; change both together. */
internal fun PaletteChoice.colours(dark: Boolean): PaletteColours = when (this) {
    PaletteChoice.CLASSIC -> if (dark)
        PaletteColours(Color(0xFF24111C), Color(0xFF291621), Color(0xFF341D2A), Color(0xFF553245), Color(0xFFFCEAF1), Color(0xFFD9B5C6), Color(0xFFFFA6C2), Color(0xFF27101C), Color(0xFF623148))
    else
        PaletteColours(Color(0xFFFFF2F3), Color(0xFFFAE9ED), Color(0xFFFFF0F2), Color(0xFFEAC9D5), Color(0xFF3E1930), Color(0xFF694454), Color(0xFFA32651), Color(0xFFFFF8FB), Color(0xFFEAC9D5))
    PaletteChoice.ROSEWATER -> if (dark)
        PaletteColours(Color(0xFF1F0F19), Color(0xFF26131F), Color(0xFF301A28), Color(0xFF4E2F43), Color(0xFFFBE9F0), Color(0xFFCFAABB), Color(0xFFFF9FBD), Color(0xFF2A0F1D), Color(0xFF5A2B42))
    else
        PaletteColours(Color(0xFFFFF4F2), Color(0xFFF9E8E8), Color(0xFFFFF8F6), Color(0xFFE7C5CC), Color(0xFF36152B), Color(0xFF644350), Color(0xFF9C2152), Color(0xFFFFF8FA), Color(0xFFE9C7D0))
    PaletteChoice.WHISKY -> if (dark)
        PaletteColours(Color(0xFF17110D), Color(0xFF1D1611), Color(0xFF271D16), Color(0xFF43342A), Color(0xFFF6EAD8), Color(0xFFBFAA90), Color(0xFFE3B25A), Color(0xFF1D1408), Color(0xFF4A3520))
    else
        PaletteColours(Color(0xFFF7EFE0), Color(0xFFEFE3CD), Color(0xFFFBF5E8), Color(0xFFD9C4A0), Color(0xFF2A1D12), Color(0xFF5E4A35), Color(0xFF8F2020), Color(0xFFFFF6EA), Color(0xFFDCC7A0))
    PaletteChoice.TIDEWATER -> if (dark)
        PaletteColours(Color(0xFF0A1620), Color(0xFF0E1C28), Color(0xFF14283A), Color(0xFF254560), Color(0xFFE6F1F7), Color(0xFF9FB8C8), Color(0xFF5FD0D0), Color(0xFF06222A), Color(0xFF1D4A5E))
    else
        PaletteColours(Color(0xFFF1F7F9), Color(0xFFE4EFF3), Color(0xFFF8FCFD), Color(0xFFBDD5DF), Color(0xFF0F2A38), Color(0xFF3F5A69), Color(0xFF0A6C80), Color(0xFFF2FCFF), Color(0xFFBCD8E2))
    PaletteChoice.MARQUEE -> if (dark)
        PaletteColours(Color(0xFF0B0B0D), Color(0xFF101012), Color(0xFF17171A), Color(0xFF2E2E34), Color(0xFFFFFFFF), Color(0xFFB4B4BE), Color(0xFFF5E642), Color(0xFF0B0B0D), Color(0xFF2B2A14))
    else
        PaletteColours(Color(0xFFFBFAF5), Color(0xFFF0EFE6), Color(0xFFFFFFFF), Color(0xFFD0CDBD), Color(0xFF0B0B0D), Color(0xFF494950), Color(0xFF2323D9), Color(0xFFFFFFFF), Color(0xFFDCDACB))
    PaletteChoice.NEWSPRINT -> if (dark)
        PaletteColours(Color(0xFF141413), Color(0xFF191918), Color(0xFF212120), Color(0xFF3A3A37), Color(0xFFEFEDE6), Color(0xFFAEABA0), Color(0xFFB5C78A), Color(0xFF1A2010), Color(0xFF2F3326))
    else
        PaletteColours(Color(0xFFF3F2EE), Color(0xFFEAE8E2), Color(0xFFF8F7F3), Color(0xFFC9C5B8), Color(0xFF1F1F1D), Color(0xFF4B4B46), Color(0xFF4D5F3A), Color(0xFFF8F8F0), Color(0xFFD6D3C6))
    PaletteChoice.VELVET -> if (dark)
        PaletteColours(Color(0xFF120E1F), Color(0xFF181329), Color(0xFF211A38), Color(0xFF3B305F), Color(0xFFEFEAFF), Color(0xFFB0A4D6), Color(0xFFFFB454), Color(0xFF1F1204), Color(0xFF3A2A63))
    else
        PaletteColours(Color(0xFFF6F3FB), Color(0xFFECE6F6), Color(0xFFFBF9FE), Color(0xFFC9BAE3), Color(0xFF221840), Color(0xFF4C4170), Color(0xFF5B2FC4), Color(0xFFFBF8FF), Color(0xFFD2C6EA))
    PaletteChoice.FOREST -> if (dark)
        PaletteColours(Color(0xFF0E1712), Color(0xFF121D17), Color(0xFF19281F), Color(0xFF2D4638), Color(0xFFE9F3E6), Color(0xFFA3BBA2), Color(0xFFFF9A76), Color(0xFF2A0F06), Color(0xFF25472F))
    else
        PaletteColours(Color(0xFFF2F5EC), Color(0xFFE6ECDC), Color(0xFFF8FAF3), Color(0xFFC3D2AE), Color(0xFF15281C), Color(0xFF435A49), Color(0xFFA53410), Color(0xFFFFF8F3), Color(0xFFCDDBB8))
    PaletteChoice.CLAY -> if (dark)
        PaletteColours(Color(0xFF1E120D), Color(0xFF25160F), Color(0xFF2F1C14), Color(0xFF50321F), Color(0xFFFBEADC), Color(0xFFD0AD94), Color(0xFFFF9A62), Color(0xFF2A1006), Color(0xFF5A3320))
    else
        PaletteColours(Color(0xFFFBF1E6), Color(0xFFF4E4D2), Color(0xFFFFF7EE), Color(0xFFDFBF9F), Color(0xFF3A1A12), Color(0xFF6B4538), Color(0xFFA83A18), Color(0xFFFFF7F0), Color(0xFFE6C8A8))
}

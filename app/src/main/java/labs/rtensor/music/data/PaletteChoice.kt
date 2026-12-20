package labs.rtensor.music.data

/**
 * The set of colours the whole app is painted in, each with a dark and a light form. The same nine
 * as Hum for Mac, under the same stored names. The colours live with the theme (ui/Palettes.kt).
 */
enum class PaletteChoice(val wire: String, val label: String, val mood: String) {
    CLASSIC("classic", "Black Cherry", "Black Cherry at night, Rosewater by day"),
    ROSEWATER("rosewater", "Rosewater Refined", "A late-afternoon florist"),
    WHISKY("whisky", "Whisky & Brass", "A back-room bar at 1am"),
    TIDEWATER("tidewater", "Tidewater", "A cold harbour at dawn"),
    MARQUEE("marquee", "Marquee", "A gig poster"),
    NEWSPRINT("newsprint", "Newsprint", "A Sunday arts supplement"),
    VELVET("velvet", "Velvet Booth", "A late-night vinyl bar"),
    FOREST("forest", "Forest Radio", "A cabin shortwave at night"),
    CLAY("clay", "Clay", "A terracotta studio at golden hour");

    companion object {
        val DEFAULT = CLASSIC
        fun parse(value: String?): PaletteChoice = entries.firstOrNull { it.wire == value } ?: DEFAULT
    }
}

package labs.rtensor.music.ui

import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.KeyboardArrowUp
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import labs.rtensor.music.data.LyricLine
import labs.rtensor.music.data.SyncedLyricsSource
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.unit.Dp
import labs.rtensor.music.data.TranslatedLyrics
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.isActive
import androidx.compose.foundation.interaction.collectIsDraggedAsState
import kotlinx.coroutines.flow.collectLatest
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import labs.rtensor.music.data.Lyrics
import labs.rtensor.music.data.Source
import labs.rtensor.music.data.Track

/** How long the lyrics wait after the reader stops scrolling before they return to the current line. */
private const val FollowPauseMs = 2500L

/** The Original / English choice is one setting for every song, remembered across sessions. */
private const val LyricsPrefs = "lyrics_prefs"

/** Writes lyrics in English letters: (track id, text). Provided by the app; the default does nothing. */
internal val LocalLyricsTranslate = staticCompositionLocalOf<suspend (String, String) -> TranslatedLyrics?> { { _, _ -> null } }

/** Time-synced lyrics for a song: (track). Provided by the app; the default has none. */
internal val LocalSyncedLyrics = staticCompositionLocalOf<suspend (Track) -> List<LyricLine>> { { emptyList() } }

/**
 * The height of the area the lyrics can use, when the screen pins the player and scrolls only what is
 * below it. The lyric window then fills that area (under the Lyrics row and the Original / English
 * chips) instead of guessing from the screen height, so the current line is always on screen.
 */
internal val LocalLyricsViewport = compositionLocalOf<Dp?> { null }

/** Space the Lyrics row and the Original / English chips take above the lyric window. */
private val LyricsHeaderHeight = 120.dp

/**
 * Lyrics that follow the music: the current line is large and bright, the rest sit back, and the list
 * glides to keep the current line in view. Tapping a line jumps the song there. Dragging the list
 * pauses the following until the next line begins.
 */
@Composable
private fun SyncedLyricsView(lines: List<LyricLine>, positions: StateFlow<Long>?, onSeek: (Long) -> Unit, reduced: Boolean) {
    // The live playback clock; only the current line is derived from it, so the list recomposes when a line changes, not on every tick.
    val clock = (positions ?: remember { MutableStateFlow(0L) }).collectAsState()
    val active by remember(lines) { derivedStateOf { SyncedLyricsSource.activeIndex(lines, clock.value) } }
    val list = rememberLazyListState()
    // A window sized to the phone (never a thin strip), with padding of half its height so the current
    // line rests in the middle, with the previous and next lines visible around it.
    val viewport = LocalLyricsViewport.current
    val height = if (viewport != null) (viewport - LyricsHeaderHeight).coerceIn(200.dp, 520.dp)
        else (LocalConfiguration.current.screenHeightDp * .42f).coerceIn(240f, 440f).dp
    // The current line rests a little above the middle, so the next lines show below it.
    val topPadding = height * .20f
    val bottomPadding = (height - topPadding - 40.dp).coerceAtLeast(0.dp)
    // Only the reader's own finger (a drag, or the fling after it) pauses the following; the list's own glides never do.
    var programmatic by remember { mutableStateOf(false) }
    var touchedAt by remember { mutableLongStateOf(0L) }
    val dragged by list.interactionSource.collectIsDraggedAsState()
    // One loop decides where the list should be: on each new line, and whenever the reader lets go, it
    // waits out the pause and glides back to the current line, so it never stays stranded on an old line.
    LaunchedEffect(list, lines) {
        snapshotFlow { Triple(active, dragged, list.isScrollInProgress && !programmatic) }.collectLatest { (index, held, coasting) ->
            if (held || coasting) { touchedAt = System.currentTimeMillis(); return@collectLatest }
            val wait = FollowPauseMs - (System.currentTimeMillis() - touchedAt)
            if (wait > 0) delay(wait)
            if (index < 0) return@collectLatest
            programmatic = true
            try { if (reduced) list.scrollToItem(index) else list.animateScrollToItem(index) }
            catch (e: CancellationException) { if (!currentCoroutineContext().isActive) throw e } // a finger took over the glide
            finally { programmatic = false }
        }
    }
    val scheme = MaterialTheme.colorScheme
    val accent = LocalAccent.current.accent
    val activeColour = if (LocalLook.current.hum) remember(accent, scheme.background, scheme.onBackground) {
        markOn(accent, scheme.background, scheme.onBackground)
    } else scheme.onBackground
    LazyColumn(Modifier.fillMaxWidth().height(height), state = list, contentPadding = PaddingValues(top = topPadding, bottom = bottomPadding)) {
        itemsIndexed(lines, key = { i, line -> "$i:${line.timeMs}" }) { i, line ->
            val distance = if (active < 0) 2 else kotlin.math.abs(i - active)
            val alpha by animateFloatAsState(if (distance == 0) 1f else if (distance == 1) .55f else .35f, tween(if (reduced) 0 else 320), label = "lyric-alpha")
            val scale by animateFloatAsState(if (distance == 0) 1f else .88f, tween(if (reduced) 0 else 320), label = "lyric-scale")
            Text(line.text, Modifier.fillMaxWidth().clickable(role = Role.Button) { onSeek(line.timeMs) }.padding(vertical = 8.dp)
                .graphicsLayer { this.alpha = alpha; scaleX = scale; scaleY = scale; transformOrigin = TransformOrigin(0f, .5f) },
                fontSize = 26.sp, lineHeight = 32.sp, fontWeight = FontWeight.Bold, color = if (distance == 0) activeColour else scheme.onBackground)
        }
    }
}

private sealed interface LyricsLoad {
    data object Loading : LyricsLoad
    data class Done(val lyrics: Lyrics) : LyricsLoad
    data object Failed : LyricsLoad
}

/**
 * The song's lyrics from YouTube Music, under the controls. Collapsed it is one quiet row; opening
 * it fetches the words once per song. Songs from other sources have none, so the row is not shown.
 */
@Composable
internal fun LyricsPanel(track: Track, onLyrics: suspend (Track) -> Lyrics?, reduced: Boolean, open: Boolean, onOpenChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier, positions: StateFlow<Long>? = null, onSeek: (Long) -> Unit = {}, header: Boolean = true) {
    if (track.source != Source.YOUTUBE) return
    // The screen owns whether the lyrics are open, so a swipe on the cover can open them too.
    var attempt by remember { mutableIntStateOf(0) }
    var load by remember(track.id) { mutableStateOf<LyricsLoad>(LyricsLoad.Loading) }
    LaunchedEffect(track.id, open, attempt) {
        if (!open) return@LaunchedEffect
        load = LyricsLoad.Loading
        load = try { LyricsLoad.Done(onLyrics(track) ?: Lyrics("", "")) }
            catch (e: CancellationException) { throw e }
            catch (_: Exception) { LyricsLoad.Failed }
    }
    // Time-synced lines, when the open lyrics library has this song. They replace the plain text and follow the music.
    val loadSynced = LocalSyncedLyrics.current
    var synced by remember(track.id) { mutableStateOf<List<LyricLine>>(emptyList()) }
    LaunchedEffect(track.id, open) {
        if (!open || synced.isNotEmpty()) return@LaunchedEffect
        // A lookup that could not reach the library (weak signal, a VPN) is tried again a few times, and again on the next open.
        for (wait in longArrayOf(0, 3_000, 10_000, 30_000)) {
            delay(wait)
            try { synced = loadSynced(track); break } catch (e: CancellationException) { throw e } catch (_: Exception) {}
        }
    }
    val scheme = MaterialTheme.colorScheme
    // Original or English (romanised) is one choice for every song, kept across sessions and changeable here at any time.
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences(LyricsPrefs, android.content.Context.MODE_PRIVATE) }
    var english by remember { mutableStateOf(prefs.getBoolean("english", false)) }
    fun choose(value: Boolean) { english = value; prefs.edit().putBoolean("english", value).apply() }
    Column(modifier.fillMaxWidth().animateContentSize(tween(if (reduced) 0 else 240))) {
        // Hum's Lyrics | Up next switch names and closes the panel itself, so it hides this row.
        if (header) Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).clickable(role = Role.Button) { onOpenChange(!open) }
            .semantics { contentDescription = if (open) "Hide lyrics" else "Show lyrics" },
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
            Text("Lyrics", Modifier.semantics { heading() }, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = scheme.onBackground)
            Icon(if (open) Icons.Outlined.KeyboardArrowUp else Icons.Outlined.KeyboardArrowDown, null, tint = scheme.onSurfaceVariant)
        }
        if (open) {
            Row(Modifier.padding(bottom = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(!english, { choose(false) }, label = { Text("Original") })
                FilterChip(english, { choose(true) }, label = { Text("English") })
            }
        }
        if (open) when (val state = load) {
            LyricsLoad.Loading -> HumSpinner(Modifier.padding(vertical = 16.dp).size(22.dp))
            LyricsLoad.Failed -> Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Couldn’t load lyrics.", fontSize = 14.sp, color = scheme.onSurfaceVariant)
                TextButton(onClick = { attempt++ }) { Text("Try again") }
            }
            is LyricsLoad.Done -> if (state.lyrics.available || synced.isNotEmpty()) {
                // YouTube Music has one version, in the language the song was written in. English is the same
                // words in English letters ("nanu"), fetched only when asked for and remembered for the song.
                val translate = LocalLyricsTranslate.current
                var translation by remember(track.id) { mutableStateOf<TranslatedLyrics?>(null) }
                var translating by remember(track.id) { mutableStateOf(false) }
                var translateFailed by remember(track.id) { mutableStateOf(false) }
                var tries by remember(track.id) { mutableIntStateOf(0) }
                val sourceText = if (synced.isNotEmpty()) synced.joinToString("\n") { it.text } else state.lyrics.text
                LaunchedEffect(track.id, english, tries, sourceText) {
                    if (!english) return@LaunchedEffect
                    translating = true; translateFailed = false
                    try { translation = translate(track.id + ":" + sourceText.hashCode(), sourceText) }
                    catch (e: CancellationException) { throw e }
                    catch (_: Exception) { translateFailed = true }
                    translating = false
                }
                val shown = if (english) translation?.text else state.lyrics.text
                // English lines keep the original's timing when the result came back line for line.
                val englishLines = translation?.text?.lines()?.filter { it.isNotBlank() }
                val timed = if (synced.isEmpty()) emptyList() else if (!english) synced
                    else if (englishLines != null && englishLines.size == synced.size) synced.mapIndexed { i, line -> LyricLine(line.timeMs, englishLines[i]) } else emptyList()
                when {
                    timed.isNotEmpty() -> SyncedLyricsView(timed, positions, onSeek, reduced)
                    english && translating -> HumSpinner(Modifier.padding(vertical = 16.dp).size(22.dp))
                    english && translateFailed -> Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Couldn’t write these lyrics in English.", fontSize = 14.sp, color = scheme.onSurfaceVariant)
                        TextButton(onClick = { tries++ }) { Text("Try again") }
                    }
                    shown != null -> Text(shown, Modifier.padding(top = 8.dp), fontSize = 17.sp, lineHeight = 27.sp, color = scheme.onBackground)
                }
                if (english && shown != null && translation?.sourceLanguage == "en") Text("These lyrics are already in English.",
                    Modifier.padding(top = 12.dp), fontSize = 12.sp, lineHeight = 16.sp, color = scheme.onSurfaceVariant)
                Spacer(Modifier.size(8.dp))
            } else Text("No lyrics for this song.", Modifier.padding(vertical = 8.dp), fontSize = 14.sp, color = scheme.onSurfaceVariant)
        }
    }
}

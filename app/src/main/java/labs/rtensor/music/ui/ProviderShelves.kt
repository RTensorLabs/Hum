package labs.rtensor.music.ui

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.snapping.SnapPosition
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.layout.layout
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import labs.rtensor.music.MusicState
import labs.rtensor.music.data.FeedEntry
import labs.rtensor.music.data.FeedSection
import labs.rtensor.music.data.Track

internal val LocalFeedSectionOpen = staticCompositionLocalOf<(FeedSection?) -> Unit> { {} }
internal val LocalPlaySongs = staticCompositionLocalOf<(Track, List<Track>) -> Unit> { { _, _ -> } }
internal val LocalHomeFilterSelect = staticCompositionLocalOf<(String?) -> Unit> { {} }

/** The page's side margin. Rows that scroll sideways run through it to the screen edge and rest on it. */
internal val LocalPageGutter = compositionLocalOf { 0.dp }

/** Widens a row by the page margin on both sides, so its items slide off the screen edge instead of stopping at the margin. */
internal fun Modifier.bleed(gutter: Dp): Modifier = if (gutter == 0.dp) this else layout { measurable, constraints ->
    val extra = gutter.roundToPx() * 2
    val placeable = measurable.measure(constraints.copy(
        minWidth = if (constraints.hasBoundedWidth) constraints.minWidth + extra else constraints.minWidth,
        maxWidth = if (constraints.hasBoundedWidth) constraints.maxWidth + extra else constraints.maxWidth))
    layout((placeable.width - extra).coerceAtLeast(0), placeable.height) { placeable.place(-extra / 2, 0) }
}

@Composable
internal fun ProviderFilters(state: MusicState) {
    // Hum is music only: YouTube Music's Podcasts chip is left out.
    val filters = state.homeFilters.filterNot { it.contains("podcast", ignoreCase = true) }
    if (filters.isEmpty()) return
    val select = LocalHomeFilterSelect.current
    LazyRow(Modifier.fillMaxWidth().padding(top = 12.dp).bleed(LocalPageGutter.current), contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = LocalPageGutter.current), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        item { FilterChip(state.homeFilter == null, { select(null) }, label = { Text("All") }) }
        itemsIndexed(filters, key = { i, title -> "$i:$title" }) { _, title ->
            FilterChip(state.homeFilter == title, { select(title) }, label = { Text(title) })
        }
    }
}

/** Real provider sections and item order. No invented mixes, genres or community playlists. */
internal fun LazyListScope.providerShelves(sections: List<FeedSection>, onEntry: (FeedEntry) -> Unit, gap: Dp = 20.dp) {
    itemsIndexed(sections, key = { i, section -> "provider-shelf:$i:${section.title}" }) { shelfIndex, section ->
        val open = LocalFeedSectionOpen.current
        val play = LocalPlaySongs.current
        val songs = remember(section) { section.items.filter { it.videoId.isNotBlank() || it.kind == "spotify_track" }.map(FeedEntry::asTrack) }
        Column(Modifier.fillMaxWidth().padding(top = gap).cascade(shelfIndex, LocalReducedMotion.current)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = { open(section) }, modifier = Modifier.weight(1f), contentPadding = PaddingValues(0.dp)) {
                    if (LocalLook.current.hum) Text(section.title, Modifier.weight(1f).semantics { heading() }, fontFamily = HumDisplay, fontSize = 24.sp,
                        lineHeight = 28.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-.02).em, maxLines = 1, overflow = TextOverflow.Ellipsis,
                        color = MaterialTheme.colorScheme.onSurface)
                    else Text(section.title, Modifier.weight(1f).semantics { heading() }, fontSize = 21.sp, fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurface)
                    Text("›", fontSize = 26.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                if (songs.isNotEmpty()) TextButton(onClick = { play(songs.first(), songs) }) {
                    Icon(Icons.Outlined.PlayArrow, null, Modifier.size(16.dp)); Text("Play all", fontSize = 12.sp)
                }
            }
            if (section.title.equals("Speed dial", ignoreCase = true)) SpeedDial(section.items, onEntry)
            else if (section.items.all { it.kind == "browse" }) LazyRow(Modifier.bleed(LocalPageGutter.current), contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = LocalPageGutter.current), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                itemsIndexed(section.items, key = { i, entry -> "$i:${entry.id}" }) { _, entry ->
                    OutlinedButton(onClick = { onEntry(entry) }, shape = LocalLook.current.card) { Text(entry.title, maxLines = 1) }
                }
            } else if (songs.size == section.items.size && songs.size >= 3) {
                BoxWithConstraints(Modifier.fillMaxWidth()) {
                    val width = minOf(maxWidth, 310.dp)
                    val rowHeight = 24.5.dp + maxOf(48.dp, (35 * LocalDensity.current.fontScale + 3).dp)
                    LazyRow(Modifier.bleed(LocalPageGutter.current), contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = LocalPageGutter.current), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                        itemsIndexed(songs.chunked(4), key = { i, _ -> i }) { _, group ->
                            Column(Modifier.width(width)) {
                                repeat(4) { index ->
                                    val track = group.getOrNull(index)
                                    if (track == null) Spacer(Modifier.height(rowHeight))
                                    else TrackRow(track, false, false, { play(track, listOf(track)) }, null, Modifier.height(rowHeight), singleLine = true)
                                }
                            }
                        }
                    }
                }
            } else LazyRow(Modifier.bleed(LocalPageGutter.current), contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = LocalPageGutter.current), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                itemsIndexed(section.items, key = { i, entry -> "$i:${entry.id}" }) { _, entry ->
                    val song = entry.takeIf { it.videoId.isNotBlank() || it.kind == "spotify_track" }?.asTrack()
                    val artwork = song ?: Track(entry.id, entry.title, entry.subtitle, "", entry.artwork)
                    Column(Modifier.width(140.dp).clip(LocalLook.current.art)
                        .then(if (song != null) Modifier.songClickable(song) { onEntry(entry) } else Modifier.clickable { onEntry(entry) })) {
                        Artwork(artwork, Modifier.size(140.dp).clip(LocalLook.current.art), size = 140.dp)
                        Text(entry.title, Modifier.padding(top = 8.dp), maxLines = 1, overflow = TextOverflow.Ellipsis, fontWeight = FontWeight.Medium, fontSize = 13.sp)
                        Text(entry.subtitle, Modifier.padding(top = 3.dp), maxLines = 1, overflow = TextOverflow.Ellipsis,
                            color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                    }
                }
            }
        }
    }
}

/**
 * YouTube Music's Speed dial as it reads there: small square tiles three across and two down, so six
 * picks are in reach at once; swiping sideways brings the next six.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun SpeedDial(entries: List<FeedEntry>, onEntry: (FeedEntry) -> Unit) {
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val gap = 8.dp
        val tile = (maxWidth - gap * 2) / 3
        val state = rememberLazyListState()
        LazyRow(state = state, horizontalArrangement = Arrangement.spacedBy(gap),
            flingBehavior = rememberSnapFlingBehavior(state, SnapPosition.Start)) {
            itemsIndexed(entries.chunked(6), key = { i, _ -> i }) { _, page ->
                Column(Modifier.width(maxWidth), verticalArrangement = Arrangement.spacedBy(gap)) {
                    page.chunked(3).forEach { row ->
                        Row(horizontalArrangement = Arrangement.spacedBy(gap)) {
                            row.forEach { entry -> SpeedDialTile(entry, tile, onEntry) }
                        }
                    }
                }
            }
        }
    }
}

/** One Speed dial pick: the artwork, with its name over a shade along the bottom. */
@Composable
private fun SpeedDialTile(entry: FeedEntry, size: Dp, onEntry: (FeedEntry) -> Unit) {
    val song = entry.takeIf { it.videoId.isNotBlank() || it.kind == "spotify_track" }?.asTrack()
    val artwork = song ?: Track(entry.id, entry.title, entry.subtitle, "", entry.artwork)
    Box(Modifier.size(size).clip(LocalLook.current.art)
        .then(if (song != null) Modifier.songClickable(song) { onEntry(entry) } else Modifier.clickable { onEntry(entry) })) {
        Artwork(artwork, Modifier.size(size), size = size)
        Box(Modifier.matchParentSize().background(Brush.verticalGradient(.45f to Color.Transparent, 1f to Color.Black.copy(alpha = .85f))))
        Text(entry.title, Modifier.align(Alignment.BottomStart).padding(8.dp), maxLines = 2, overflow = TextOverflow.Ellipsis,
            fontSize = 12.sp, lineHeight = 15.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
    }
}

/**
 * A section opened from its arrow: the whole shelf laid out to scroll down the page, songs as a list
 * and everything else (albums, playlists) as a two-column grid, with no second heading.
 */
internal fun LazyListScope.expandedShelf(sections: List<FeedSection>, onEntry: (FeedEntry) -> Unit) {
    sections.forEachIndexed { sectionIndex, section ->
        val songs = section.items.filter { it.videoId.isNotBlank() || it.kind == "spotify_track" }
        if (songs.size == section.items.size && songs.isNotEmpty()) {
            val tracks = songs.map(FeedEntry::asTrack)
            itemsIndexed(tracks, key = { i, t -> "expanded:$sectionIndex:$i:${t.id}" }) { _, track ->
                val play = LocalPlaySongs.current
                TrackRow(track, false, false, { play(track, tracks) }, null)
            }
        } else {
            itemsIndexed(section.items.chunked(2), key = { i, _ -> "expanded:$sectionIndex:row$i" }) { _, pair ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    pair.forEach { entry ->
                        val song = entry.takeIf { it.videoId.isNotBlank() || it.kind == "spotify_track" }?.asTrack()
                        val artwork = song ?: Track(entry.id, entry.title, entry.subtitle, "", entry.artwork)
                        Column(Modifier.weight(1f).clip(LocalLook.current.art).clickable { onEntry(entry) }) {
                            Artwork(artwork, Modifier.fillMaxWidth().aspectRatio(1f).clip(LocalLook.current.art), size = 170.dp)
                            Text(entry.title, Modifier.padding(top = 8.dp), maxLines = 2, overflow = TextOverflow.Ellipsis, fontWeight = FontWeight.Medium, fontSize = 14.sp)
                            if (entry.subtitle.isNotBlank()) Text(entry.subtitle, Modifier.padding(top = 3.dp), maxLines = 1, overflow = TextOverflow.Ellipsis,
                                color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                        }
                    }
                    if (pair.size == 1) Spacer(Modifier.weight(1f))
                }
            }
        }
    }
}

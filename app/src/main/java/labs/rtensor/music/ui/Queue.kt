package labs.rtensor.music.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.KeyboardArrowUp
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.Text
import androidx.compose.material3.rememberSwipeToDismissBoxState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import kotlin.math.roundToInt
import kotlinx.coroutines.delay
import labs.rtensor.music.data.Track

/**
 * Whether a player [height] tall has room for the Up next card as well as the title, the controls and a
 * cover still worth showing. Below that (a phone on its side, a short split-screen window, a small phone
 * with large text) the card goes; swiping up on the cover still opens Up next.
 */
internal fun humShowsUpNextCard(height: Dp, fontScale: Float): Boolean =
    height >= HumFixedHeight + HumTextHeight * fontScale + HumSmallestCover

/** The player's spacing, seek line, transport and card padding, then the text that grows with the font setting. */
private val HumFixedHeight = 227.dp
private val HumTextHeight = 159.dp
private val HumSmallestCover = 72.dp

/**
 * Under Hum's player controls, within reach of the thumb: what plays next and how many songs wait.
 * Tapping it (or swiping up) opens Up next.
 */
@Composable
internal fun UpNextCard(next: Track?, count: Int, emptyNote: String, modifier: Modifier, onOpen: () -> Unit) {
    val scheme = MaterialTheme.colorScheme
    Row(modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(scheme.onBackground.copy(alpha = .08f))
        .clickable(onClickLabel = "Open Up next", role = Role.Button, onClick = onOpen).padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically) {
        if (next != null) {
            Artwork(next, Modifier.size(48.dp).clip(RoundedCornerShape(8.dp)), size = 48.dp)
            Spacer(Modifier.width(12.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(if (count > 0) "Up next · $count" else "Up next", style = MonoSmall, color = scheme.onSurfaceVariant)
            Text(next?.title ?: emptyNote, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = scheme.onBackground,
                maxLines = if (next != null) 1 else 2, overflow = TextOverflow.Ellipsis)
            if (next != null) Text(next.artist, fontSize = 13.sp, color = scheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Icon(Icons.Outlined.KeyboardArrowUp, null, Modifier.padding(start = 8.dp).size(22.dp), tint = scheme.onSurfaceVariant)
    }
}

/** A row being dragged: its key, the slot it started in and how far the finger has moved. */
private data class QueueDrag(val key: String, val from: Int, val offset: Float, val dropped: Boolean = false)

/**
 * Hum's Up next: a pinned heading with Close, then the songs. The handle drags a song
 * to a new place, and swiping a row to the left takes it out of the queue.
 */
@Composable
internal fun HumQueue(upcoming: List<IndexedValue<Track>>, keys: List<String>, actions: SongActionCallbacks, onSkipTo: (Int) -> Unit,
    onClose: () -> Unit, modifier: Modifier, tail: LazyListScope.() -> Unit) {
    val scheme = MaterialTheme.colorScheme
    var drag by remember { mutableStateOf<QueueDrag?>(null) }
    var rowHeight by remember { mutableIntStateOf(0) }
    // Once the move lands, the dragged song is no longer in its old slot, so the offsets drop away
    // in the same frame as the new order. A refused move snaps back after a moment.
    LaunchedEffect(drag?.dropped) { if (drag?.dropped == true) { delay(300); drag = null } }
    val active = drag?.takeIf { keys.indexOf(it.key) == it.from }
    val list = rememberLazyListState()
    // A lazy list follows its first visible row when the order changes. A queue should stay where the
    // finger left it: at the top after Shuffle or a move to the front, and in place after a drag.
    fun keepPlace() = list.requestScrollToItem(list.firstVisibleItemIndex, list.firstVisibleItemScrollOffset)
    val head = keys.firstOrNull()
    val shownHead = remember { arrayOf(head) }
    if (shownHead[0] != head) {
        shownHead[0] = head
        Snapshot.withoutReadObservation { if (list.firstVisibleItemIndex == 0) list.requestScrollToItem(0) }
    }
    fun targetOf(it: QueueDrag) = (it.from + (it.offset / rowHeight.coerceAtLeast(1)).roundToInt()).coerceIn(0, keys.lastIndex.coerceAtLeast(0))
    Column(modifier) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(if (upcoming.isEmpty()) "Up next" else "Up next · ${upcoming.size}", fontFamily = HumDisplay, fontSize = 20.sp,
                fontWeight = FontWeight.ExtraBold, color = scheme.onBackground, modifier = Modifier.weight(1f).semantics { heading() })
            IconButton(onClick = onClose) { Icon(Icons.Outlined.KeyboardArrowDown, "Close Up next", tint = scheme.onSurfaceVariant) }
        }
        LazyColumn(Modifier.fillMaxSize(), list, contentPadding = PaddingValues(bottom = 8.dp)) {
            items(upcoming.size, key = { keys[it] }) { slot ->
                val (index, item) = upcoming[slot]
                val key = keys[slot]
                val target = active?.let(::targetOf)
                val shift = when {
                    active == null || target == null -> 0f
                    slot == active.from -> active.offset.coerceIn(-active.from * rowHeight.toFloat(), (keys.lastIndex - active.from) * rowHeight.toFloat())
                    slot > active.from && slot <= target -> -rowHeight.toFloat()
                    slot < active.from && slot >= target -> rowHeight.toFloat()
                    else -> 0f
                }
                val base = index - slot
                val currentSlot by rememberUpdatedState(slot)
                val currentBase by rememberUpdatedState(base)
                val song by rememberUpdatedState(item)
                val lifted = active?.key == key
                fun move(by: Int): Boolean {
                    val to = currentSlot + by
                    if (to !in keys.indices) return false
                    keepPlace()
                    actions.moveQueued(currentBase + currentSlot, currentBase + to, song)
                    return true
                }
                Box(Modifier.then(if (drag == null) Modifier.animateItem(fadeOutSpec = null) else Modifier)
                    .zIndex(if (lifted) 1f else 0f).graphicsLayer { translationY = shift }
                    .onSizeChanged { rowHeight = it.height }
                    .clip(RoundedCornerShape(10.dp))
                    .background(if (lifted) scheme.surfaceVariant else androidx.compose.ui.graphics.Color.Transparent)) {
                    SwipeToRemove(onRemove = { actions.removeQueued(currentBase + currentSlot, song) }) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            TrackRow(item, false, false, { onSkipTo(index) }, null, Modifier.weight(1f),
                                SongMenuTarget(item, queueIndex = index), singleLine = true)
                            Box(Modifier.size(width = 40.dp, height = 56.dp)
                                .pointerInput(key) {
                                    detectVerticalDragGestures(
                                        onDragStart = { drag = QueueDrag(key, currentSlot, 0f) },
                                        onDragCancel = { drag = null },
                                        onDragEnd = {
                                            drag?.let { done ->
                                                val to = targetOf(done)
                                                if (to == done.from) drag = null
                                                else {
                                                    keepPlace()
                                                    actions.moveQueued(currentBase + done.from, currentBase + to, song)
                                                    drag = done.copy(dropped = true)
                                                }
                                            }
                                        },
                                    ) { change, amount -> change.consume(); drag = drag?.let { it.copy(offset = it.offset + amount) } }
                                }
                                .semantics {
                                    contentDescription = "Reorder ${item.title}"
                                    customActions = listOf(CustomAccessibilityAction("Move up") { move(-1) },
                                        CustomAccessibilityAction("Move down") { move(1) })
                                }, contentAlignment = Alignment.Center) {
                                Icon(Glyph.DragHandle, null, Modifier.size(20.dp), tint = scheme.onSurfaceVariant)
                            }
                        }
                    }
                }
            }
            tail()
        }
    }
}

/** Swipe a queue row to the left to remove it; the red "Remove" shows only while it moves. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SwipeToRemove(onRemove: () -> Unit, content: @Composable () -> Unit) {
    val scheme = MaterialTheme.colorScheme
    val state = rememberSwipeToDismissBoxState(positionalThreshold = { it * .4f })
    val remove by rememberUpdatedState(onRemove)
    LaunchedEffect(state.currentValue) {
        if (state.currentValue == SwipeToDismissBoxValue.EndToStart) {
            remove()
            // Still here: the queue changed underneath, so put the row back.
            delay(400)
            state.reset()
        }
    }
    SwipeToDismissBox(state, enableDismissFromStartToEnd = false, backgroundContent = {
        if (state.dismissDirection == SwipeToDismissBoxValue.EndToStart) Row(
            Modifier.fillMaxSize().background(scheme.errorContainer).padding(horizontal = 20.dp),
            horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Outlined.Close, null, Modifier.size(18.dp), tint = scheme.onErrorContainer)
            Spacer(Modifier.width(8.dp))
            Text("Remove", fontSize = 13.sp, color = scheme.onErrorContainer)
        }
    }) { content() }
}

/** Shuffle and Repeat, either side of Hum's transport. */
@Composable
internal fun QueueModeButton(label: String, image: androidx.compose.ui.graphics.vector.ImageVector, on: Boolean, enabled: Boolean, onClick: () -> Unit) {
    val scheme = MaterialTheme.colorScheme
    val accent = playingColour()
    Box(
        Modifier.size(48.dp).clip(CircleShape).clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        Icon(image, null, Modifier.size(22.dp), tint = when {
            !enabled -> scheme.onSurfaceVariant.copy(alpha = .4f)
            on -> accent
            else -> scheme.onSurfaceVariant
        })
        if (on) Box(Modifier.align(Alignment.BottomCenter).padding(bottom = 4.dp).size(4.dp).clip(CircleShape).background(accent))
    }
}

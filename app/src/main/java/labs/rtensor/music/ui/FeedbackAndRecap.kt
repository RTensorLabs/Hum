package labs.rtensor.music.ui

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.os.Build
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.withFrameNanos
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import java.io.File
import java.text.DateFormat
import java.util.Date
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import labs.rtensor.music.BuildConfig
import labs.rtensor.music.data.LibraryStore
import labs.rtensor.music.data.ListeningHistory
import labs.rtensor.music.data.PlayEvent
import labs.rtensor.music.data.Recap
import labs.rtensor.music.data.RecapPeriod

/** What goes along with feedback, so a report can be understood. The sender sees it before sending. */
internal fun feedbackDetails(context: Context): String =
    "Hum ${BuildConfig.VERSION_NAME} · Android ${Build.VERSION.RELEASE} · ${Build.MANUFACTURER} ${Build.MODEL} · Hum ID ${LibraryStore(context).humId}"

/** Opens Android's share sheet: the sender picks the app and who receives it. */
private fun share(context: Context, send: Intent) {
    runCatching { context.startActivity(Intent.createChooser(send, "Send with").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
}

/** A few lines about what to add or fix, handed to whichever app the sender chooses. Hum sends nothing itself. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun FeedbackSheet(onDismiss: () -> Unit) {
    val context = LocalContext.current
    var message by rememberSaveable { mutableStateOf("") }
    val details = remember { feedbackDetails(context) }
    val scheme = MaterialTheme.colorScheme
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().imePadding().verticalScroll(rememberScrollState()).padding(start = 24.dp, end = 24.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Send feedback", Modifier.semantics { heading() }, style = MaterialTheme.typography.titleLarge)
            OutlinedTextField(message, { message = it.take(2000) }, Modifier.fillMaxWidth(), minLines = 4, maxLines = 8,
                label = { Text("What should Hum do next?") })
            Text("Sent with it: $details", fontSize = 12.sp, lineHeight = 17.sp, color = scheme.onSurfaceVariant)
            Button(enabled = message.isNotBlank(), modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp), onClick = {
                share(context, Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, "Hum feedback")
                    .putExtra(Intent.EXTRA_TEXT, "${message.trim()}\n\n$details"))
                onDismiss()
            }) { Text("Choose where to send") }
        }
    }
}

/** [noun] as it reads after [count]: one minute, but no minutes and two minutes. */
internal fun nounFor(count: Long, noun: String): String = if (count == 1L) noun else "${noun}s"

/** Your listening recap: a card made on the phone from its own history, ready to share as a picture. */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
internal fun RecapSheet(events: List<PlayEvent>, keepsHistory: Boolean, onDismiss: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val layer = rememberGraphicsLayer()
    // Bumped by Share so the card is recorded again where it now stands. A recording made while the
    // sheet was still sliding in misses whatever was below the screen then.
    var shot by remember { mutableIntStateOf(0) }
    var period by rememberSaveable { mutableStateOf(RecapPeriod.MONTH) }
    val recap = remember(events, period) { Recap.of(events, period) }
    val scheme = MaterialTheme.colorScheme
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, bottom = 24.dp)) {
            Text("Your recap", Modifier.semantics { heading() }, fontFamily = HumDisplay, fontSize = 26.sp, fontWeight = FontWeight.ExtraBold)
            // Wraps on a narrow phone rather than cutting the last label off.
            FlowRow(Modifier.fillMaxWidth().padding(vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                RecapPeriod.entries.forEach { FilterChip(period == it, { period = it }, label = { Text(it.label, maxLines = 1) }) }
            }
            if (recap.plays == 0) {
                Text(if (keepsHistory) "Play a few songs and your recap appears here." else "Turn on Keep listening history in Settings to get a recap.",
                    color = scheme.onSurfaceVariant, modifier = Modifier.padding(vertical = 24.dp))
                return@Column
            }
            RecapCard(recap, period, Modifier.drawWithContent {
                shot
                layer.record { this@drawWithContent.drawContent() }
                drawLayer(layer)
            })
            if (events.size >= ListeningHistory.MAX_EVENTS) Text("Hum keeps your latest ${ListeningHistory.MAX_EVENTS} plays, so older ones are not counted.",
                fontSize = 12.sp, color = scheme.onSurfaceVariant, modifier = Modifier.padding(top = 8.dp))
            Spacer(Modifier.height(14.dp))
            Button(onClick = {
                scope.launch {
                    runCatching {
                        shot++
                        withFrameNanos {}
                        withFrameNanos {}
                        val picture = layer.toImageBitmap().asAndroidBitmap()
                        val file = withContext(Dispatchers.IO) {
                            File(context.cacheDir, "share").apply { mkdirs() }.resolve("hum-recap.png").also { target ->
                                target.outputStream().use { picture.copy(Bitmap.Config.ARGB_8888, false).compress(Bitmap.CompressFormat.PNG, 100, it) }
                            }
                        }
                        val uri = FileProvider.getUriForFile(context, "${context.packageName}.updates", file)
                        share(context, Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, uri)
                            .apply { clipData = ClipData.newRawUri("Hum recap", uri) }.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
                    }
                }
            }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("Share picture") }
        }
    }
}

@Composable
private fun RecapCard(recap: Recap, period: RecapPeriod, modifier: Modifier) {
    val scheme = MaterialTheme.colorScheme
    val since = remember(recap.since) { DateFormat.getDateInstance(DateFormat.MEDIUM).format(Date(recap.since)) }
    val shape = RoundedCornerShape(20.dp)
    Column(modifier.fillMaxWidth().clip(shape).background(scheme.surfaceVariant).cardEdge(LocalLook.current, shape).padding(20.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("hum.", fontFamily = HumDisplay, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, color = scheme.primary, modifier = Modifier.weight(1f))
            Text("${period.label} · from $since", fontSize = 11.sp, color = scheme.onSurfaceVariant)
        }
        Spacer(Modifier.height(12.dp))
        Text("${recap.minutes}", fontFamily = HumDisplay, fontSize = 64.sp, lineHeight = 68.sp, fontWeight = FontWeight.ExtraBold, color = scheme.primary)
        Text("${nounFor(recap.minutes, "minute")} of music", fontSize = 14.sp, color = scheme.onSurface)
        Text(listOf(recap.plays to "play", recap.songs to "song", recap.artists to "artist")
            .joinToString(" · ") { (count, word) -> "$count ${nounFor(count.toLong(), word)}" },
            fontSize = 12.sp, color = scheme.onSurfaceVariant, modifier = Modifier.padding(top = 4.dp))
        Text("Top songs", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = scheme.primary, modifier = Modifier.padding(top = 18.dp, bottom = 4.dp))
        recap.topSongs.forEachIndexed { index, (track, plays) ->
            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("${index + 1}", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = scheme.onSurfaceVariant, modifier = Modifier.width(20.dp))
                Artwork(track, Modifier.size(36.dp).clip(RoundedCornerShape(6.dp)), size = 36.dp)
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text(track.title, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, color = scheme.onSurface)
                    Text(track.artist, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, color = scheme.onSurfaceVariant)
                }
                Text("×$plays", fontSize = 12.sp, color = scheme.onSurfaceVariant, modifier = Modifier.padding(start = 8.dp))
            }
        }
        if (recap.topArtists.isNotEmpty()) {
            Text("Top artists", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = scheme.primary, modifier = Modifier.padding(top = 16.dp, bottom = 4.dp))
            recap.topArtists.forEachIndexed { index, (artist, plays) ->
                Row(Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
                    Text("${index + 1}", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = scheme.onSurfaceVariant, modifier = Modifier.width(20.dp))
                    Text(artist, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, color = scheme.onSurface, modifier = Modifier.weight(1f))
                    Text("×$plays", fontSize = 12.sp, color = scheme.onSurfaceVariant, modifier = Modifier.padding(start = 8.dp))
                }
            }
        }
    }
}

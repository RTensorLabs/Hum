package labs.rtensor.music

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import android.net.Uri
import android.provider.Settings
import java.io.File
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialProviderConfigurationException
import androidx.credentials.exceptions.NoCredentialException
import androidx.credentials.exceptions.GetCredentialException
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.coroutines.Job
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import labs.rtensor.music.auth.DeviceYouTubeSignIn
import labs.rtensor.music.auth.GoogleAccountSignIn
import androidx.media3.common.util.UnstableApi
import labs.rtensor.music.ui.MusicApp
import android.content.ComponentName
import androidx.media3.common.MediaItem
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import labs.rtensor.music.playback.MusicPlaybackService

@UnstableApi
class MainActivity : ComponentActivity() {
    private val model: MusicViewModel by viewModels()
    private var sharedQuery by mutableStateOf<String?>(null)
    private var pendingInstall: String? = null
    private var voiceController: ListenableFuture<MediaController>? = null
    private val googleSignIn by lazy { GoogleAccountSignIn(applicationContext) }
    private var googleJob: Job? = null
    private val installPermission = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        pendingInstall?.let { path ->
            pendingInstall = null
            if (packageManager.canRequestPackageInstalls()) installApk(path)
            else model.updateMessage("Allow updates from Hum in Android Settings, then tap Install again.")
        }
    }

    private val youtubeSignIn = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        model.finishYouTubeSignIn(result.resultCode == RESULT_OK, result.data?.getStringExtra(YouTubeLoginActivity.PROBLEM))
    }
    private var appleTicket = -1L
    private val spotifySignIn = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        model.completeSpotifySignIn(result.resultCode == RESULT_OK,
            result.data?.getStringExtra(labs.rtensor.music.spotify.SpotifyLoginActivity.PROBLEM))
    }
    private val appleSignIn = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val ticket = result.data?.getLongExtra(labs.rtensor.music.apple.AppleWebLoginActivity.TICKET, appleTicket) ?: appleTicket
        val session = if (result.resultCode == RESULT_OK) result.data?.getStringExtra(labs.rtensor.music.apple.AppleWebLoginActivity.SESSION) else null
        model.finishAppleSignIn(ticket, session, result.data?.getStringExtra(labs.rtensor.music.apple.AppleWebLoginActivity.PROBLEM))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        appleTicket = savedInstanceState?.getLong("appleTicket", -1) ?: -1
        // A recreated activity (rotation, process restore) gets the same SEND intent back;
        // the share was already searched, so only a fresh launch accepts it.
        sharedQuery = sharedQuery(intent, restored = savedInstanceState != null)
        if (savedInstanceState == null) acceptTidalSignIn(intent)
        acceptVoiceSearch(intent, restored = savedInstanceState != null)
        setContent {
            val state by model.state.collectAsStateWithLifecycle()
            val notifications = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {}
            // Saved across recreation, so rotating the phone never asks a second time.
            var asked by rememberSaveable { mutableStateOf(false) }
            LaunchedEffect(state.current) {
                if (state.current != null && !asked && Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    asked = true
                    notifications.launch(Manifest.permission.POST_NOTIFICATIONS)
                }
            }
            val local = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
                uris.forEach { runCatching { contentResolver.takePersistableUriPermission(it, Intent.FLAG_GRANT_READ_URI_PERMISSION) } }
                model.importLocalFiles(uris)
            }
            val songFolder = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
                if (uri != null) {
                    runCatching { contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
                    model.importLocalFolder(uri)
                }
            }
            val exportFolder = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
                if (uri != null) {
                    runCatching { contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION) }
                    model.exportDownloads(uri)
                }
            }
            val playlistFile = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
                uri?.let { model.importPlaylistFile(it) }
            }
            val playlistAudioFolder = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
                if (uri != null) {
                    runCatching { contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
                    model.importPlaylistFolder(uri)
                }
            }
            val playlistsFolder = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
                if (uri != null) {
                    runCatching { contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
                    model.importPlaylistsFolder(uri)
                }
            }
            val mastersFolder = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
                if (uri != null) {
                    runCatching { contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
                    model.indexMasters(uri)
                }
            }
            MusicApp(
                state = state,
                songActions = remember { labs.rtensor.music.ui.SongActionCallbacks(
                    playNext = model::playNext, addToQueue = model::addToQueue, startRadio = model::startRadio, removeQueued = model::removeQueued,
                    moveQueued = model::moveQueued, shuffleQueue = model::shuffleQueue, cycleRepeat = model::cycleRepeat,
                    download = model::download, removeDownload = model::removeDownload,
                    loadPlaylists = model::loadPlaylists, openPlaylist = model::openPlaylist, closePlaylist = model::closePlaylist,
                    createPlaylist = model::createPlaylist, addToPlaylist = model::addToPlaylist, renamePlaylist = model::renamePlaylist,
                    deletePlaylist = model::deletePlaylist, removeFromPlaylist = model::removeFromPlaylist, rate = model::rateSong,
                    showPlaylistImport = model::showPlaylistImport, dismissPlaylistImport = model::dismissPlaylistImport,
                    importPlaylistAccount = model::importPlaylistAccount, importPlaylistLink = model::importPlaylistLink,
                    selectPlaylistImport = model::importPlaylistChoice, confirmPlaylistImport = model::confirmPlaylistImport,
                    choosePlaylistFile = { playlistFile.launch(arrayOf("*/*")) }, choosePlaylistFolder = { playlistAudioFolder.launch(null) }, choosePlaylistsFolder = { playlistsFolder.launch(null) },
                    connectYouTube = ::connectYouTube, dismissMessage = { model.actionMessage(null) }) },
                onSuggestion = model::selectSuggestion, onRemoveSearch = model::removeSearch, onClearSearches = model::clearSearches, onHomeFilter = model::homeFilter,
                onBrowseNavigation = { entry, nested -> model.browse(entry, nested) }, onCollectionBack = model::backCollection,
                onQuery = model::setQuery, onSearch = model::search,
                onPlay = model::play, onToggle = model::toggle,
                onPrevious = model::previous, onNext = model::next, onSkipTo = model::skipTo,
                onSeek = model::seek, onSave = model::save,
                onTheme = model::theme, onAccent = model::accent, onPalette = model::palette,
                onOpenLocal = { local.launch(labs.rtensor.music.data.LocalAudioImporter.PICKER_TYPES) },
                onImportFolder = { songFolder.launch(null) }, onExportDownloads = { exportFolder.launch(null) },
                onChooseMasters = { mastersFolder.launch(null) }, onClearMasters = model::clearMasters,
                onConnectSource = model::connectSource, onRemoveSource = model::removeSource,
                onConnectTidal = ::connectTidal, onDisconnectTidal = model::disconnectTidal, onCancelTidal = model::cancelTidalSignIn,
                onConnectApple = {
                    appleTicket = model.beginAppleSignIn()
                    appleSignIn.launch(Intent(this, labs.rtensor.music.apple.AppleWebLoginActivity::class.java)
                        .putExtra(labs.rtensor.music.apple.AppleWebLoginActivity.TICKET, appleTicket))
                },
                onNativeApple = { startActivity(Intent(this, labs.rtensor.music.apple.AppleNativeSetupActivity::class.java)) },
                onDisconnectApple = model::disconnectApple, onCancelApple = model::cancelAppleSignIn,
                onClearHistory = model::clearHistory, onRetry = model::retry, onDismissError = model::clearError,
                sharedQuery = sharedQuery,
                onShareConsumed = { sharedQuery = null },
                onRefreshFeed = { model.refreshFeed(fresh = true) }, onMoreFeed = { model.refreshFeed(true) },
                onBrowse = model::browse, onRetryCollection = model::retryCollection,
                onConnect = ::connectYouTube, onWebSignIn = { openYouTubeBrowser() },
                onGoogleSignIn = ::chooseGoogleAccount,
                onGoogleSignOut = {
                    model.forgetGoogleProfile()
                    lifecycleScope.launch { try { googleSignIn.clearSelection() } catch (e: CancellationException) { throw e } catch (_: Exception) { /* Local sign-out is complete. */ } }
                }, onCancelGoogle = { googleJob?.cancel(); model.googleSelectionEnded() },
                onDisconnect = model::disconnectAccount,
                onCancelConnect = { googleJob?.cancel(); model.cancelAccountConnection() },
                onRefreshExplore = { model.refreshExplore(fresh = true) },
                onCheckUpdates = model::checkUpdates, onDownloadUpdate = model::downloadUpdate,
                onInstallUpdate = { state.update.apkPath?.let(::requestInstall) },
                onAutoplay = model::autoplay, onTrackHistory = model::trackHistory,
                onRetryRadio = model::retryRadio,
                onProcessing = model::processing,
                playbackPosition = model.playbackPosition,
                audioLevels = model.audioLevels, onMetering = model::setMetering,
                onDeveloperOptions = model::developerOptions,
                onRecommendationEngine = model::recommendationEngine,
                onConnectSpotify = {
                    model.beginSpotifySignIn()
                    spotifySignIn.launch(Intent(this, labs.rtensor.music.spotify.SpotifyLoginActivity::class.java))
                },
                onDisconnectSpotify = model::disconnectSpotify,
                onMoreCollection = model::moreCollection,
                onRemovePlay = model::removePlay, onRefreshForYou = model::refreshForYou,
            )
        }
    }

    private fun openYouTubeBrowser(deviceUrl: String? = null) {
        model.connectAccount()
        youtubeSignIn.launch(Intent(this, YouTubeLoginActivity::class.java).apply {
            model.state.value.googleProfile?.email?.let { putExtra(YouTubeLoginActivity.LOGIN_HINT, it) }
            deviceUrl?.let { putExtra(YouTubeLoginActivity.DEVICE_LOGIN_URL, it) }
        })
    }
    private suspend fun connectSelectedAccount(email: String) {
        model.connectAccount()
        // Some Google providers disallow web-session tickets for third-party apps.
        // Never treat an identity token as a YouTube session or invent a ticket.
        val url = withTimeoutOrNull(12_000) {
            try { DeviceYouTubeSignIn().loginUrl(this@MainActivity, email) }
            catch (e: CancellationException) { throw e }
            catch (_: Exception) { null }
        }
        openYouTubeBrowser(url)
    }
    private fun connectYouTube() {
        val profile = model.state.value.googleProfile ?: return chooseGoogleAccount()
        if (googleJob?.isActive == true) return
        googleJob = lifecycleScope.launch {
            try { connectSelectedAccount(profile.email) }
            catch (e: CancellationException) { model.cancelAccountConnection(); throw e }
        }
    }
    private fun chooseGoogleAccount() {
        if (googleJob?.isActive == true) return
        model.googleSelecting()
        googleJob = lifecycleScope.launch {
            try {
                val profile = googleSignIn.select(this@MainActivity)
                val changed = model.googleSelected(profile)
                if (changed || !model.state.value.account.connected) connectSelectedAccount(profile.email)
            } catch (_: GetCredentialCancellationException) { model.googleSelectionEnded(); model.cancelAccountConnection() }
            catch (e: CancellationException) { model.googleSelectionEnded(); model.cancelAccountConnection(); throw e }
            catch (_: NoCredentialException) { model.googleSelectionEnded("No Google account is available. Add one in Android Settings, or use YouTube sign-in below.") }
            catch (_: GetCredentialProviderConfigurationException) { model.googleSelectionEnded("Update Google Play services to choose a device account, or use YouTube sign-in below.") }
            catch (error: GetCredentialException) {
                val status = Regex("""\[(\d{1,5})\]""").find(error.message.orEmpty())?.groupValues?.get(1)?.toIntOrNull()
                val type = error.type.substringAfterLast('.').takeIf { it.matches(Regex("[A-Za-z_0-9]{1,70}")) } ?: "UNKNOWN"
                model.googleSelectionEnded(if (status == 10) "Google rejected the app registration (10). Check the package name and signing fingerprint in Google Cloud."
                    else "Google account selection failed ($type). Retry, or use YouTube sign-in below.")
            }
            catch (_: Exception) { model.googleSelectionEnded("Google sign-in could not be verified. Check your connection and retry, or use YouTube sign-in below.") }
        }
    }

    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); setIntent(intent); acceptShare(intent); acceptTidalSignIn(intent); acceptVoiceSearch(intent, restored = false) }
    override fun onDestroy() { voiceController?.let(MediaController::releaseFuture); voiceController = null; super.onDestroy() }
    override fun onSaveInstanceState(outState: Bundle) { outState.putLong("appleTicket", appleTicket); super.onSaveInstanceState(outState) }

    private fun connectTidal() {
        lifecycleScope.launch {
            val url = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { model.beginTidalSignIn() } ?: return@launch
            runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE)) }
                .onFailure { model.cancelTidalSignIn() }
        }
    }
    private fun acceptTidalSignIn(intent: Intent?) {
        val uri = intent?.data?.toString() ?: return
        if (intent.action != Intent.ACTION_VIEW || !labs.rtensor.music.sources.TidalAccount.isCallback(uri)) return
        intent.data = null
        model.finishTidalSignIn(uri)
    }

    /** "Play … on Music": the playback service searches and plays, as it does for the car;
     * the search also opens on screen so the driver or listener can choose another result. */
    private fun acceptVoiceSearch(intent: Intent?, restored: Boolean) {
        val query = voiceQuery(intent, restored) ?: return
        if (query.isNotBlank()) sharedQuery = query
        voiceController?.let(MediaController::releaseFuture)
        val future = MediaController.Builder(this, SessionToken(this, ComponentName(this, MusicPlaybackService::class.java))).buildAsync()
        voiceController = future
        future.addListener({
            val controller = runCatching { future.get() }.getOrNull() ?: return@addListener
            controller.setMediaItem(MediaItem.Builder().setRequestMetadata(MediaItem.RequestMetadata.Builder().setSearchQuery(query).build()).build())
            controller.prepare(); controller.play()
        }, ContextCompat.getMainExecutor(this))
    }

    private fun acceptShare(intent: Intent?) {
        sharedQuery(intent, restored = false)?.let { sharedQuery = it }
    }

    companion object {
        /** The query of a fresh "play from search" request ("" means play anything), or null. */
        internal fun voiceQuery(intent: Intent?, restored: Boolean): String? {
            if (restored || intent == null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return null
            if (intent.action != android.provider.MediaStore.INTENT_ACTION_MEDIA_PLAY_FROM_SEARCH) return null
            return intent.getStringExtra(android.app.SearchManager.QUERY).orEmpty().trim().take(400)
        }

        /**
         * The text of a "Share to Music" intent, or null when there is none or it was already
         * handled: a restored activity and a launch from Recents replay the original intent.
         */
        internal fun sharedQuery(intent: Intent?, restored: Boolean): String? {
            if (restored || intent == null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return null
            if (intent.action != Intent.ACTION_SEND || intent.type != "text/plain") return null
            return intent.getStringExtra(Intent.EXTRA_TEXT)?.take(400)
        }
    }

    private fun requestInstall(path: String) {
        if (!packageManager.canRequestPackageInstalls()) {
            pendingInstall = path
            installPermission.launch(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
        } else installApk(path)
    }
    private fun installApk(path: String) {
        runCatching {
            val file = File(path)
            require(file.canonicalFile.parentFile == File(cacheDir, "updates").canonicalFile && file.isFile)
            val uri = FileProvider.getUriForFile(this, "$packageName.updates", file)
            startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
        }.onFailure { model.updateMessage("Android could not open the installer. Retry the download.") }
    }
}

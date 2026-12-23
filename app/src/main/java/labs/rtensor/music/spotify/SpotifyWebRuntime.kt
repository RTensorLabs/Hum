package labs.rtensor.music.spotify

import android.annotation.SuppressLint
import android.content.Context
import android.content.MutableContextWrapper
import android.graphics.Bitmap
import android.net.Uri
import android.os.Looper
import android.webkit.*
import kotlinx.coroutines.*
import labs.rtensor.music.data.AccountSession
import org.json.JSONObject
import java.io.IOException
import java.util.UUID

/** Lives exclusively in :spotify_metadata. No audio, remote navigation bridge or token API. */
internal interface SpotifyLoginObserver {
    fun pageChanged(url: String, finished: Boolean)
    fun failed(problem: SpotifySignInProblem)
}

internal class SpotifyWebRuntime private constructor(private val context: Context) {
    private val vault = AccountSession(context, "spotify_metadata_session")
    /** The page borrows the sign-in activity while it is on screen, so Spotify's own pickers and
     * dialogs (the phone-number country list) have a window. Hidden, it holds only the app. */
    private val host = MutableContextWrapper(context)
    /** After Android ended this process mid sign-in, reopen Spotify itself if it kept the session. */
    private var resumeLogin = false
    private val waiting = mutableMapOf<String, CompletableDeferred<JSONObject>>()
    private var channel: WebMessagePort? = null
    private var ready = CompletableDeferred<Unit>()
    private var browser: WebView? = null
    /** Also read by WebView's network thread, which decides what the hidden page may download. */
    @Volatile private var loginObserver: SpotifyLoginObserver? = null
    private var document = 0L
    private val pageScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var pageGuard: Job? = null
    private var attachWatch: Job? = null
    private var unused: Job? = null
    /** The document the catalogue script was last put into. */
    private var attached = -1L
    /** The page did not load (no connection), or stopped answering: the next request loads it again. */
    private var broken = false
    private class PageChanged : IOException("Spotify page changed")
    private val script by lazy { context.assets.open("spotify/catalogue.js").bufferedReader().use { it.readText() } }
    val canRequest get() = channel != null
    val hasBrowser get() = browser != null

    @SuppressLint("SetJavaScriptEnabled")
    fun view(): WebView {
        check(Looper.myLooper() == Looper.getMainLooper())
        browser?.let { it.onResume(); return it }
        val view = WebView(host)
        browser = view
        view.settings.apply {
            javaScriptEnabled = true; domStorageEnabled = true
            useWideViewPort = true; loadWithOverviewMode = true
            allowFileAccess = false; allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            mediaPlaybackRequiresUserGesture = true
            // The sign-in page needs its logo and challenge images from the first request.
            blockNetworkImage = loginObserver == null
            setSupportMultipleWindows(false)
            javaScriptCanOpenWindowsAutomatically = false
            // Request the catalogue's desktop layout using the installed Chromium version.
            val version = Regex("Chrome/([0-9.]+)").find(userAgentString)?.groupValues?.get(1) ?: "120.0.0.0"
            userAgentString = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/$version Safari/537.36"
        }
        CookieManager.getInstance().setAcceptCookie(true)
        // Spotify's login embeds captcha/challenge frames from other hosts; without third-party
        // cookies they never finish and the page stays blank. Only while the login is showing.
        CookieManager.getInstance().setAcceptThirdPartyCookies(view, loginObserver != null)
        view.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) { request.deny() }
        }
        view.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (view !== browser) return true
                val blocked = if (request.isForMainFrame) !navigationAllowed(request.url, loginObserver != null) else !SpotifySignInNavigation.allowedSubframe(request.url)
                if (blocked && request.isForMainFrame) loginObserver?.failed(SpotifySignInProblem.blocked(SpotifySignInNavigation.hostOf(request.url)))
                return blocked
            }
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                if (loginObserver != null || request.isForMainFrame || catalogueNeeds(request.url)) null
                else WebResourceResponse("text/plain", "utf-8", 204, "No Content", mapOf("Access-Control-Allow-Origin" to "*"), java.io.ByteArrayInputStream(ByteArray(0)))
            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                if (view !== browser) return
                document++
                invalidatePage()
                loginObserver?.pageChanged(url.orEmpty(), false)
                pageGuard?.cancel()
                val generation = document
                attachWatch?.cancel()
                // The catalogue needs the page's scripts, not everything it goes on to load: waiting for the
                // whole page took longer than a request may on a slow connection.
                if (loginObserver == null && playerOrigin(url)) attachWatch = pageScope.launch {
                    while (generation == document && attached != generation) {
                        delay(250)
                        view.evaluateJavascript("location.origin === 'https://open.spotify.com' && document.readyState !== 'loading'") { parsed ->
                            if (parsed == "true" && generation == document) attach(view, generation) {}
                        }
                    }
                }
                pageGuard = pageScope.launch {
                    delay(25_000)
                    if (generation == document && loginObserver != null) {
                        view.evaluateJavascript("Boolean(document.body && (document.querySelector('input,button') || document.body.innerText.trim().length > 40))") { rendered ->
                            if (generation == document && rendered != "true") loginObserver?.failed(SpotifySignInProblem.EMPTY_PAGE)
                        }
                    }
                }
            }
            override fun onPageFinished(view: WebView, url: String?) {
                if (view !== browser) return
                if (!playerOrigin(url)) {
                    loginObserver?.pageChanged(url.orEmpty(), true)
                    if (loginObserver != null && SpotifySignInNavigation.spotifyLogin(url)) view.evaluateJavascript(SpotifySignInNavigation.HIDE_EMBEDDED_PROVIDERS, null)
                    if (SpotifySignInNavigation.refusedByGoogle(url)) loginObserver?.failed(SpotifySignInProblem.GOOGLE_REFUSED)
                    return
                }
                if (!broken) { attach(view, document) { loginObserver?.pageChanged(url.orEmpty(), true) }; return }
                // During sign-in the listener can go back and on after an error. Spotify's own player is a page that works again.
                val generation = document
                view.evaluateJavascript(PLAYER_LOADED) { loaded ->
                    if (loaded != "true" || generation != document || view !== browser) return@evaluateJavascript
                    broken = false
                    attach(view, generation) { loginObserver?.pageChanged(url.orEmpty(), true) }
                }
            }
            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (view !== browser) return
                if (request.isForMainFrame) { pageGuard?.cancel(); pageBroke(); loginObserver?.failed(SpotifySignInProblem.PAGE_FAILED) }
            }
            override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, errorResponse: WebResourceResponse) {
                if (view !== browser) return
                if (!request.isForMainFrame) return
                pageGuard?.cancel()
                pageBroke()
                val url = request.url.toString()
                val google = SpotifySignInNavigation.refusedByGoogle(url) ||
                    (errorResponse.statusCode == 403 && SpotifySignInNavigation.googleAccounts(url))
                loginObserver?.failed(if (google) SpotifySignInProblem.GOOGLE_REFUSED else SpotifySignInProblem.PAGE_ERROR)
            }
            override fun onReceivedSslError(view: WebView?, handler: SslErrorHandler, error: android.net.http.SslError?) {
                handler.cancel()
                if (view !== browser) return
                pageGuard?.cancel()
                pageBroke()
                loginObserver?.failed(SpotifySignInProblem.INSECURE)
            }
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                if (view !== browser) return true
                pageGuard?.cancel()
                invalidate("Spotify catalogue stopped. Reconnect Spotify.")
                (view.parent as? android.view.ViewGroup)?.removeView(view)
                view.destroy(); browser = null
                loginObserver?.failed(SpotifySignInProblem.PAGE_STOPPED)
                return true
            }
        }
        val cookie = runCatching { vault.load()?.let(::JSONObject)?.optString("cookie") }.getOrNull().orEmpty()
        cookie.split(';').map(String::trim).filter { it.startsWith("sp_dc=") || it.startsWith("sp_key=") }.forEach {
            CookieManager.getInstance().setCookie(PLAYER, "$it; Domain=.spotify.com; Path=/; Secure; HttpOnly")
        }
        val firstPage = when {
            loginObserver == null -> PLAYER
            resumeLogin && hasSessionHint() -> PLAYER
            else -> SpotifySignInNavigation.loginUrl()
        }
        resumeLogin = false
        loginObserver?.pageChanged(firstPage, false)
        view.loadUrl(firstPage)
        return view
    }
    /** Puts the catalogue script into the current document once, and opens its message channel. */
    private fun attach(view: WebView, expected: Long, done: () -> Unit) {
        if (attached == expected) { done(); return }
        view.evaluateJavascript(script) {
            if (view !== browser || expected != document || !playerOrigin(view.url)) return@evaluateJavascript
            if (attached == expected) { done(); return@evaluateJavascript }
            attached = expected
            channel?.close()
            val ports = view.createWebMessageChannel()
            channel = ports[0]
            ports[0].setWebMessageCallback(object : WebMessagePort.WebMessageCallback() {
                override fun onMessage(port: WebMessagePort?, message: WebMessage?) {
                    if (port !== channel) return
                    val raw = message?.data ?: return
                    if (raw.length > 524288) { invalidate("Spotify returned too much catalogue data."); return }
                    val result = runCatching { JSONObject(raw) }.getOrNull() ?: return
                    val promise = waiting.remove(result.optString("id")) ?: return
                    if (result.optBoolean("ok")) promise.complete(result.optJSONObject("result") ?: JSONObject())
                    else promise.completeExceptionally(SpotifyCatalogueException(result.optString("error")))
                }
            })
            view.postWebMessage(WebMessage("rtensor-spotify-catalogue", arrayOf(ports[1])), Uri.parse(PLAYER))
            ready.complete(Unit)
            done()
        }
    }
    /** Fail what is waiting now; an error page never answers, so the next request loads Spotify again. */
    private fun pageBroke() {
        broken = true
        invalidate("Spotify could not be reached.")
    }
    fun showLogin(observer: SpotifyLoginObserver, fresh: Boolean, window: Context? = null): WebView {
        val existing = browser
        loginObserver = observer
        window?.let { host.baseContext = it }
        resumeLogin = !fresh && existing == null
        return view().apply {
            settings.blockNetworkImage = false
            CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
            if (fresh && existing != null) openSignIn()
            else observer.pageChanged(url ?: SpotifySignInNavigation.loginUrl(), channel != null)
        }
    }
    fun hideLogin(observer: SpotifyLoginObserver) {
        if (loginObserver !== observer) return
        pageGuard?.cancel()
        browser?.let { (it.parent as? android.view.ViewGroup)?.removeView(it) }
        loginObserver = null
        host.baseContext = context
        browser?.let {
            it.settings.blockNetworkImage = true
            CookieManager.getInstance().setAcceptThirdPartyCookies(it, false)
            it.onPause()
        }
    }
    /** Fresh rendering process/view, while keeping Spotify's existing cookies. */
    fun reloadLogin(observer: SpotifyLoginObserver, window: Context): WebView {
        browser?.clearCache(true)
        close()
        return showLogin(observer, fresh = false, window = window)
    }
    fun hasSessionHint(): Boolean = CookieManager.getInstance().getCookie(PLAYER).orEmpty().split(';')
        .any { it.trim().startsWith("sp_dc=") && it.substringAfter('=').isNotBlank() }
    fun openPlayer() = navigate(PLAYER)
    fun openSignIn() = navigate(SpotifySignInNavigation.loginUrl())
    private fun navigate(url: String) {
        broken = false
        document++
        invalidatePage()
        loginObserver?.pageChanged(url, false)
        view().loadUrl(url)
    }
    fun closeIfIdle() { if (loginObserver == null) close() }
    suspend fun call(operation: String, args: JSONObject): JSONObject = withContext(Dispatchers.Main.immediate) {
        require(operation in setOf("profile", "home", "collection", "search", "radio", "playlists", "library"))
        if (broken && loginObserver == null) {
            // Loading the page again fails whatever else is being asked: let answers that are on their way arrive first.
            withTimeoutOrNull(GRACE_MS) { while (waiting.isNotEmpty()) delay(100) }
            if (broken && loginObserver == null) close()
        }
        closeWhenUnused()
        view()
        // Loading the page and answering are timed apart: on mobile data the first load can take most of a minute.
        withTimeout(PAGE_MS) {
            while (channel == null) {
                val pending = ready
                try { pending.await() }
                catch (_: PageChanged) { currentCoroutineContext().ensureActive() }
            }
        }
        val asked = document
        try { withTimeout(ANSWER_MS) {
            val id = UUID.randomUUID().toString()
            val result = CompletableDeferred<JSONObject>()
            waiting[id] = result
            try {
                channel?.postMessage(WebMessage(JSONObject().put("id", id).put("operation", operation).put("args", args).toString()))
                    ?: throw IOException("Spotify catalogue is still starting.")
                result.await().also { if (operation == "profile") checkpoint() }
            } finally { waiting.remove(id) }
        } } catch (e: TimeoutCancellationException) {
            if (asked == document) broken = true
            throw e
        }
    }
    /** A page nobody asks anything is closed after a while; it would go on using the battery and memory. */
    private fun closeWhenUnused() {
        unused?.cancel()
        unused = pageScope.launch {
            delay(UNUSED_MS)
            while (waiting.isNotEmpty()) delay(UNUSED_MS)
            closeIfIdle()
        }
    }
    private fun checkpoint() {
        val cookie = CookieManager.getInstance().getCookie(PLAYER).orEmpty().split(';').map(String::trim)
            .filter { it.startsWith("sp_dc=") || it.startsWith("sp_key=") }.joinToString("; ")
        if (cookie.contains("sp_dc=")) vault.save(JSONObject().put("cookie", cookie).toString())
        CookieManager.getInstance().flush()
    }
    /** Signs out on this phone. Returns once the cookie store has been written without Spotify's
     * session, so Android ending this process straight after cannot bring the old account back. */
    suspend fun disconnect() {
        vault.clear()
        close()
        withTimeoutOrNull(5_000) { labs.rtensor.music.auth.SignInWebData.eraseAndWait() }
    }
    fun close() {
        pageGuard?.cancel(); attachWatch?.cancel(); unused?.cancel()
        broken = false
        invalidate("Spotify catalogue closed.")
        browser?.let { (it.parent as? android.view.ViewGroup)?.removeView(it); it.stopLoading(); it.destroy() }
        browser = null
    }
    private fun invalidatePage() {
        channel?.close(); channel = null
        val previous = ready
        ready = CompletableDeferred()
        val pending = waiting.values.toList(); waiting.clear()
        // Main.immediate may resume a waiter inside completeExceptionally. Publish
        // the replacement first so that navigation cannot spin on the old promise.
        if (!previous.isCompleted) previous.completeExceptionally(PageChanged())
        pending.forEach { it.completeExceptionally(PageChanged()) }
    }
    private fun invalidate(message: String) {
        document++
        channel?.close(); channel = null
        val previous = ready
        ready = CompletableDeferred()
        val pending = waiting.values.toList(); waiting.clear()
        if (!previous.isCompleted) previous.completeExceptionally(IOException(message))
        pending.forEach { it.completeExceptionally(IOException(message)) }
    }
    companion object {
        private const val PLAYER = SpotifySignInNavigation.PLAYER
        private const val PAGE_MS = 60_000L
        private const val ANSWER_MS = 35_000L
        private const val GRACE_MS = 5_000L
        /** The longest a request may take; the app's side waits a little longer than this. */
        const val LIMIT_MS = PAGE_MS + ANSWER_MS + GRACE_MS
        private const val UNUSED_MS = 10 * 60_000L
        /** Spotify's player itself, not an error page under its address. */
        private const val PLAYER_LOADED = "location.origin === 'https://open.spotify.com' && Array.from(document.scripts).some(s => s.src.startsWith('https://open.spotifycdn.com/'))"
        private val DECORATION = Regex("(?i)\\.(?:woff2?|ttf|otf|png|jpe?g|gif|webp|avif|svg|ico|mp[34]|webm)$")
        /** The hidden page's own scripts, styles and data. Trackers, ads, fonts and pictures are left out: on a slow
         * connection they delayed the catalogue past its time limit. Its styles stay; the page does not start without them. */
        internal fun catalogueNeeds(uri: Uri): Boolean {
            if (uri.scheme == "data" || uri.scheme == "blob") return true
            val host = uri.host?.lowercase().orEmpty()
            val own = listOf("spotify.com", "spotifycdn.com").any { host == it || host.endsWith(".$it") }
            return own && !DECORATION.containsMatchIn(uri.path.orEmpty())
        }
        fun playerOrigin(value: String?) = SpotifySignInNavigation.player(value)
        fun navigationAllowed(uri: Uri, identityProviders: Boolean = false) = SpotifySignInNavigation.allowed(uri, identityProviders)
        private var instance: SpotifyWebRuntime? = null
        fun get(context: Context) = instance ?: SpotifyWebRuntime(context.applicationContext).also { instance = it }
    }
}

internal class SpotifyCatalogueException(val code: String) : IOException(when (code) {
    "AUTH_REQUIRED" -> "Sign in to Spotify to load its recommendations."
    "PAGE_CHANGED" -> "Spotify changed its catalogue page. Reconnect Spotify or choose YouTube Music."
    "TIMEOUT" -> "Spotify took too long to respond. Wait for the page, then retry Connect."
    "NO_RADIO" -> "Spotify has no radio for this recording."
    else -> "Spotify recommendations could not load. Retry or choose YouTube Music."
})

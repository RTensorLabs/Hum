package labs.rtensor.music.data

import android.util.Base64
import okhttp3.Call
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.URI
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

/** Bounded first-party page redirects; account credentials never cross an origin. */
internal class ProviderTransport(private val proofOnly: Boolean = false, client: OkHttpClient? = null) {
    private class RequestChain {
        private var current: Call? = null
        private var cancelled = false
        @Synchronized fun attach(call: Call) {
            if (cancelled) { call.cancel(); throw IOException("Cancelled") }
            current = call
        }
        @Synchronized fun cancel() { cancelled = true; current?.cancel() }
    }
    private val calls = ConcurrentHashMap<String, RequestChain>()
    private val client = (client ?: OkHttpClient()).newBuilder().followRedirects(false).followSslRedirects(false)
        .connectTimeout(12, TimeUnit.SECONDS).readTimeout(18, TimeUnit.SECONDS).callTimeout(24, TimeUnit.SECONDS).build()

    fun cancel(id: String) { calls.remove(id)?.cancel() }
    fun cancelAll() { calls.values.forEach(RequestChain::cancel); calls.clear() }

    internal fun request(url: String, options: String, userAgent: String, session: WebSession? = null): Request {
        require(options.length <= 1_048_576)
        val o = JSONObject(options)
        val method = o.optString("method", "GET").uppercase()
        val headers = o.optJSONObject("headers") ?: JSONObject()
        val media = isMediaUrl(url)
        require(if (proofOnly) isProofUrl(url) else isYouTubeUrl(url) || media)
        require(method in setOf("GET", "POST", "HEAD"))
        if (media) require(method == "GET" && (headers.optString("range") == "bytes=0-1" || URI(url).rawQuery.orEmpty().split('&').contains("range=0-1048575")))
        val body = if (method == "POST") o.optString("body").toRequestBody(headers.optString("content-type", "application/json").toMediaTypeOrNull()) else null
        // Signed-out requests for the proof-free player clients: no account cookie or
        // account headers, and the user agent of the client named in the request body.
        val anonymous = headers.keys().asSequence().any { it.equals(ANONYMOUS_HEADER, true) && headers.optString(it) == "1" }
        val clientAgent = headers.keys().asSequence().firstOrNull { it.equals(CLIENT_AGENT_HEADER, true) }?.let(headers::optString)
            ?.takeIf { anonymous && it.length in 1..256 && it.all { c -> c in ' '..'~' } }
        val request = Request.Builder().url(url).method(method, body).header("User-Agent", clientAgent ?: userAgent)
        headers.keys().forEach { key ->
            val lower = key.lowercase()
            if (lower !in setOf("host", "connection", "content-length", "cookie", "user-agent", ANONYMOUS_HEADER.lowercase(), CLIENT_AGENT_HEADER.lowercase()) &&
                (!(proofOnly || media) || lower !in setOf("authorization", "x-goog-authuser", "x-goog-pageid", "x-goog-visitor-id")) &&
                // A signed-out player request keeps its visitor (the embedded player needs the embed page's).
                (!anonymous || lower !in setOf("authorization", "x-goog-authuser", "x-goog-pageid", "x-goog-session-index", "x-youtube-identity-token"))) request.header(key, headers.getString(key))
        }
        if (!proofOnly && !media && !anonymous && session != null) request.header("Cookie", session.cookie)
        return request.build()
    }

    fun execute(id: String, url: String, options: String, userAgent: String, session: WebSession? = null): JSONObject {
        val chain = RequestChain()
        calls.put(id, chain)?.cancel()
        try {
            val media = isMediaUrl(url)
            var next = request(url, options, userAgent, session)
            val mayRedirect = !proofOnly && !media && next.method in setOf("GET", "HEAD")
            val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(24)
            var redirects = 0
            while (true) {
                val remaining = deadline - System.nanoTime()
                if (remaining <= 0) throw IOException("Request chain timed out")
                val call = client.newCall(next)
                call.timeout().timeout(remaining, TimeUnit.NANOSECONDS)
                chain.attach(call)
                call.execute().use { response ->
                    val target = if (mayRedirect && redirects < MAX_REDIRECTS && response.code in REDIRECT_CODES)
                        response.header("Location")?.let(next.url::resolve)?.takeIf { isYouTubeUrl(it.toString()) }
                    else null
                    if (target == null) return serialize(response, media, redirects)
                    val builder = next.newBuilder().url(target)
                    if (next.url.scheme != target.scheme || next.url.host != target.host || next.url.port != target.port) {
                        // Do not rebuild with request(...session): that would inject cookies again.
                        CROSS_ORIGIN_HEADERS.forEach(builder::removeHeader)
                    }
                    next = builder.build()
                    redirects++
                }
            }
        } catch (_: Exception) { return JSONObject().put("error", "NETWORK") }
        finally { calls.remove(id, chain) }
    }

    private fun serialize(response: Response, media: Boolean, redirects: Int): JSONObject {
        val bytes = ByteArrayOutputStream()
        response.body?.byteStream()?.use { input ->
            val buffer = ByteArray(8192)
            while (true) {
                val n = input.read(buffer); if (n < 0) break
                require(bytes.size() + n <= MAX_RESPONSE)
                bytes.write(buffer, 0, n)
                if (media && bytes.size() >= 65536) break // Read only a prefix of the actual first playback range.
            }
        }
        val responseHeaders = JSONObject()
        listOf("content-type", "content-range").forEach { name -> response.header(name)?.let { responseHeaders.put(name, it) } }
        return JSONObject().put("status", response.code).put("url", response.request.url.toString()).put("redirects", redirects)
            .put("headers", responseHeaders).put("body", Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP))
    }

    companion object {
        const val ANONYMOUS_HEADER = "X-Music-Anonymous"
        const val CLIENT_AGENT_HEADER = "X-Music-User-Agent"
        private const val MAX_RESPONSE = 8 * 1024 * 1024
        private const val MAX_REDIRECTS = 4
        /** Where Google serves the script that runs its playback check. It has used more than one folder. */
        private val PROOF_SCRIPTS = listOf("/js/th/", "/js/bg/", "/botguard/")
        private val REDIRECT_CODES = setOf(301, 302, 303, 307, 308)
        private val CROSS_ORIGIN_HEADERS = setOf("Cookie", "Authorization", "Proxy-Authorization", "X-Goog-Authuser",
            "X-Goog-PageId", "X-Goog-Visitor-Id", "X-Goog-Session-Index", "X-Youtube-Identity-Token", "Origin", "Referer")
        private fun uri(value: String): URI? = runCatching { URI(value).takeIf { it.scheme == "https" && it.userInfo == null && it.port in listOf(-1, 443) } }.getOrNull()
        fun isYouTubeUrl(value: String): Boolean = uri(value)?.host in setOf("www.youtube.com", "youtube.com", "music.youtube.com", "m.youtube.com")
        fun isMediaUrl(value: String): Boolean = uri(value)?.let { it.host?.endsWith(".googlevideo.com") == true && it.path == "/videoplayback" } ?: false
        fun isProofUrl(value: String): Boolean = uri(value)?.let {
            (it.host == "jnn-pa.googleapis.com" && it.path == "/\$rpc/google.internal.waa.v1.Waa/GenerateIT") ||
                (it.host in setOf("www.google.com", "www.gstatic.com") && PROOF_SCRIPTS.any(it.path::startsWith))
        } ?: false
    }
}

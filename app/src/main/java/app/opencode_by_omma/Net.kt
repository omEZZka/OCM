package app.opencode_by_omma

import android.content.Context
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * All traffic between the bundled UI and the local opencode server goes through here.
 * The UI never sees the port or the password, and needs no CORS or mixed-content tricks.
 */
object Net {
    private val http = OkHttpClient.Builder()
        .proxy(java.net.Proxy.NO_PROXY) // локальный сервер: прокси VPN не должен перехватывать 127.0.0.1
        .connectTimeout(5, TimeUnit.SECONDS).readTimeout(15, TimeUnit.MINUTES).writeTimeout(60, TimeUnit.SECONDS)
        .connectionPool(okhttp3.ConnectionPool(8, 10, TimeUnit.MINUTES))
        .retryOnConnectionFailure(true).build()
    private val extHttp = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS).readTimeout(90, TimeUnit.SECONDS).writeTimeout(30, TimeUnit.SECONDS)
        .followRedirects(true).followSslRedirects(true).build()
    private val proxiedExtHttp by lazy {
        extHttp.newBuilder()
            .proxy(java.net.Proxy(java.net.Proxy.Type.HTTP, java.net.InetSocketAddress("127.0.0.1", WarpManager.GATE_PORT)))
            .build()
    }
    /** External (non-local-server) requests go through the WARP gate only when WARP is enabled. */
    fun externalClient(): OkHttpClient = if (WarpManager.isProxied()) proxiedExtHttp else extHttp
    private val stream = http.newBuilder().readTimeout(0, TimeUnit.SECONDS).pingInterval(20, TimeUnit.SECONDS).build()
    private val pool = Executors.newCachedThreadPool()
    private val sockets = ConcurrentHashMap<String, WebSocket>()
    @Volatile private var sseGen = 0
    private val sseLock = Any()
    private var sseCall: okhttp3.Call? = null

    private fun base() = "127.0.0.1:${ServerState.port}"
    private fun auth() = Runtime.basic(ServerState.password)

    /** Arbitrary external URL called from the UI; result is delivered as OCEvent('exthttp', json). */
    fun extRequest(c: Context, id: String, method: String, url: String, headersJson: String, body: String, emit: (String, JSONObject) -> Unit) {
        pool.execute {
            val o = JSONObject().put("id", id)
            try {
                val cleanMethod = method.uppercase().ifEmpty { "GET" }
                val needsBody = cleanMethod == "POST" || cleanMethod == "PUT" || cleanMethod == "PATCH"
                val rb = if (needsBody) body.toRequestBody("application/json; charset=utf-8".toMediaType()) else null
                val b = Request.Builder().url(url).method(cleanMethod, rb)
                if (headersJson.isNotBlank()) {
                    try {
                        val hObj = JSONObject(headersJson)
                        val keys = hObj.keys()
                        while (keys.hasNext()) {
                            val k = keys.next()
                            val v = hObj.optString(k, "")
                            if (k.isNotBlank() && v.isNotBlank()) b.header(k, v)
                        }
                    } catch (_: Exception) {}
                }
                externalClient().newCall(b.build()).execute().use { r: Response ->
                    o.put("status", r.code)
                        .put("ok", r.isSuccessful)
                        .put("ct", r.header("Content-Type") ?: "")
                    try {
                        val body = readBody(c, id, r)
                        if (body.inline != null) o.put("body", body.inline) else o.put("file", true)
                    } catch (_: Exception) {
                        o.put("body", "")
                    }
                }
            } catch (e: Exception) {
                o.put("ok", false).put("status", 0).put("err", e.message ?: e.toString())
            }
            emit("exthttp", o)
        }
    }

    fun request(c: Context, id: String, method: String, path: String, body: String, emit: (String, JSONObject) -> Unit) {
        pool.execute {
            val o = JSONObject().put("id", id)
            try {
                val needsBody = method == "POST" || method == "PUT" || method == "PATCH"
                val rb = if (needsBody) (if (body.isEmpty()) "{}" else body).toRequestBody("application/json".toMediaType()) else null
                val req = Request.Builder().url("http://${base()}$path").header("Authorization", auth()).method(method, rb).build()
                http.newCall(req).execute().use { r: Response ->
                    o.put("status", r.code).put("ct", r.header("Content-Type") ?: "")
                    val body = readBody(c, id, r)
                    if (body.inline != null) o.put("body", body.inline) else o.put("file", true)
                }
            } catch (e: Exception) { o.put("err", e.message ?: e.toString()) }
            emit("http", o)
        }
    }


    private class ReadBody(val inline: String?)

    /**
     * Read a response body without loading the whole payload into memory.
     * Small answers stay in memory; anything above INLINE_LIMIT is streamed straight
     * to cache/resp/<id> in 8 KB chunks and fetched by the UI via /_resp/<id>.
     * ResponseBody.bytes() used to allocate the full body at once, which crashed
     * the app with OutOfMemoryError on large responses (logs, files, session export).
     */
    private fun readBody(c: Context, id: String, r: Response): ReadBody {
        val body = r.body ?: return ReadBody("")
        val source = body.source()
        val mem = okio.Buffer()
        var file: File? = null
        var out: java.io.OutputStream? = null
        val buf = ByteArray(8192)
        var total = 0L
        try {
            while (true) {
                val n = source.read(buf, 0, buf.size)
                if (n < 0) break
                total += n
                if (total > MAX_SPOOL_BYTES) throw IOException("response too large")
                if (file == null) {
                    if (mem.size + n <= INLINE_LIMIT) {
                        mem.write(buf, 0, n)
                    } else {
                        val dir = File(c.cacheDir, "resp").apply { mkdirs() }
                        // Large payloads are spooled to disk and picked up by the UI via /_resp/<id>.
                        // If the UI navigates away first, the file is never dropped: prune stale
                        // ones here, whenever we write a new spool file.
                        val cutoff = System.currentTimeMillis() - 10 * 60_000L
                        dir.listFiles()?.forEach { f ->
                            if (f.isFile && f.lastModified() < cutoff) try { f.delete() } catch (_: Exception) {}
                        }
                        val f = File(dir, id.replace("/", ""))
                        file = f
                        out = f.outputStream().buffered()
                        mem.copyTo(out)
                        mem.clear()
                        out.write(buf, 0, n)
                    }
                } else {
                    out!!.write(buf, 0, n)
                }
            }
            out?.close()
            out = null
            return if (file == null) ReadBody(mem.readUtf8()) else ReadBody(null)
        } catch (e: Exception) {
            try { out?.close() } catch (_: Exception) {}
            try { file?.delete() } catch (_: Exception) {}
            throw e
        }
    }

    private const val INLINE_LIMIT = 200_000L
    private const val MAX_SPOOL_BYTES = 512L * 1024 * 1024

    fun drop(c: Context, id: String) { try { File(File(c.cacheDir, "resp"), id.replace("/", "")).delete() } catch (_: Exception) {} }

    // ---- server-sent events: /global/event, reconnects by itself ----
    fun sseStart(emit: (String, JSONObject) -> Unit) {
        val g = resetSse()
        pool.execute { sseLoop(g, emit) }
    }

    private fun sseLoop(g: Int, emit: (String, JSONObject) -> Unit) {
        var backoff = 700L
        while (g == sseGen) {
            var connected = false
            var myCall: okhttp3.Call? = null
            try {
                val req = Request.Builder().url("http://${base()}/global/event")
                    .header("Authorization", auth()).header("Accept", "text/event-stream").build()
                val call = stream.newCall(req)
                myCall = call
                // Stop must see the call or prevent execute() entirely (no read timeout).
                synchronized(sseLock) {
                    if (g != sseGen) return
                    sseCall = call
                }
                call.execute().use { r ->
                    if (g != sseGen) { call.cancel(); return }
                    if (!r.isSuccessful) throw IOException("sse ${r.code}")
                    connected = true
                    backoff = 700L
                    emit("sse", JSONObject().put("t", "open"))
                    val src = r.body!!.source()
                    while (g == sseGen) {
                        val line = src.readUtf8Line() ?: break
                        if (g != sseGen) return
                        if (line.startsWith("data:")) emit("sse", JSONObject().put("t", "data").put("d", line.substring(5).trim()))
                    }
                }
            } catch (_: InterruptedException) {
                return
            } catch (_: Exception) {}
            if (g != sseGen) { try { myCall?.cancel() } catch (_: Exception) {}; return }
            emit("sse", JSONObject().put("t", "close"))
            // The server may still be booting (first launch after an install): back off instead of
            // hammering it every 1.5s. Reset as soon as a stream is actually established.
            try { Thread.sleep(if (connected) 700L else backoff) } catch (_: InterruptedException) { return }
            if (!connected) backoff = (backoff * 2).coerceAtMost(10_000L)
        }
    }

    private fun resetSse(): Int {
        val (generation, previous) = synchronized(sseLock) {
            sseGen++
            val old = sseCall
            sseCall = null
            sseGen to old
        }
        previous?.cancel()
        return generation
    }

    fun sseStop() { resetSse() }

    // ---- WebSocket (PTY terminal) ----
    fun wsOpen(id: String, path: String, emit: (String, JSONObject) -> Unit) {
        wsClose(id)
        val req = Request.Builder().url("ws://${base()}$path").header("Authorization", auth()).build()
        fun ev(t: String, d: String? = null) = emit("ws", JSONObject().put("id", id).put("t", t).apply { if (d != null) put("d", d) })
        // FIX (audit K2): the OLD socket's async onClosed/onFailure used to remove the NEW socket
        // from the map (plain remove(id)) — the terminal died after every reconnect. Two-arg
        // remove only deletes the entry when it still points at THIS socket.
        val listener = object : WebSocketListener() {
            override fun onOpen(ws: WebSocket, response: Response) = ev("open")
            override fun onMessage(ws: WebSocket, text: String) = ev("msg", text)
            override fun onMessage(ws: WebSocket, bytes: ByteString) {
                if (bytes.size > 0 && bytes[0].toInt() == 0) return // control frame, not terminal output
                ev("bin", bytes.base64())
            }
            override fun onClosed(ws: WebSocket, code: Int, reason: String) { sockets.remove(id, ws); ev("close") }
            override fun onFailure(ws: WebSocket, t: Throwable, response: Response?) { sockets.remove(id, ws); ev("err", t.message) }
        }
        sockets[id] = stream.newWebSocket(req, listener)
    }

    fun wsSend(id: String, text: String) { sockets[id]?.send(text) }
    fun wsClose(id: String) { sockets.remove(id)?.close(1000, null) }
}

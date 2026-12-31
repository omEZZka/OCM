package app.opencode_by_omma

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.PendingIntent
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.widget.Toast
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.provider.Settings
import android.util.Base64
import android.util.Log
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.lifecycle.lifecycleScope
import androidx.webkit.WebViewAssetLoader
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import kotlinx.coroutines.launch
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import kotlin.concurrent.thread

/**
 * One WebView with the bundled OpenCode UI (assets/ui). It only ever loads our own assets;
 * every other link opens in the system browser. All talking to the local server goes through Net.
 */
class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private lateinit var rootView: FrameLayout
    @Volatile private var lastInsets = JSONObject().put("t", 0).put("b", 0).put("l", 0).put("r", 0).put("kb", 0)
    private val ui = Handler(Looper.getMainLooper())
    private var pendingKind: String? = null
    private var pendingDir = ""
    private var fileCb: ValueCallback<Array<Uri>>? = null
    private var lastReady = false
    private var lastErr: String? = null
    private var voiceRec: android.media.MediaRecorder? = null
    private var voiceRecPath: String? = null
    @Volatile private var webReady = true
    @Volatile private var pendingPickedPath: JSONObject? = null
    @Volatile private var resStatsCache = ""
    @Volatile private var resStatsAt = 0L
    @Volatile private var resStatsBusy = false
    private val pendingIntents = mutableListOf<JSONObject>()
    private val pendingShares = mutableListOf<JSONObject>()
    @Volatile private var uiReady = false
    private val warpLock = Any()
    private val warpListenerLock = Any()
    private var warpReady = false

    /** WARP is strictly opt-in: only initialise the gate/tunnel when the user enabled a mode. */
    private fun ensureWarp() = synchronized(warpLock) {
        if (warpReady || !webReady) return@synchronized
        WarpManager.init(applicationContext)
        // Destruction must never wait for disk or socket setup under warpLock.
        synchronized(warpListenerLock) {
            if (!webReady) return
            WarpManager.setOnChange { json ->
                try { emit("warp", JSONObject(json)) } catch (_: Exception) {}
            }
            warpReady = true
        }
    }

    private val loader by lazy {
        val resp = File(cacheDir, "resp").apply { mkdirs() }
        val preview = File(cacheDir, "preview").apply { mkdirs() }
        WebViewAssetLoader.Builder()
            .setDomain("appassets.androidplatform.net")
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .addPathHandler("/_resp/", WebViewAssetLoader.InternalStoragePathHandler(this, resp))
            .addPathHandler("/_preview/", WebViewAssetLoader.InternalStoragePathHandler(this, preview))
            .build()
    }

    private val picker = registerForActivityResult(ActivityResultContracts.OpenDocument()) { onPicked(it) }
    private val pathPicker = registerForActivityResult(ActivityResultContracts.OpenDocument()) { onPathPicked(it) }
    private val imagePicker = registerForActivityResult(ActivityResultContracts.PickVisualMedia()) { onImagePicked(it) }
    private val microphonePerm = registerForActivityResult(ActivityResultContracts.RequestPermission()) { emit("perms", JSONObject()) }
    private val notifPerm = registerForActivityResult(ActivityResultContracts.RequestPermission()) { emit("perms", JSONObject()) }
    private val overlayPerm = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { emit("perms", JSONObject()) }
    // Android 10: полного доступа к файлам нет, вместо него обычные разрешения на хранилище
    private val storagePerm = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { emit("perms", JSONObject()) }
    private val chooser = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        fileCb?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(r.resultCode, r.data)); fileCb = null
    }
    private var speechRec: SpeechRecognizer? = null
    private var pendingVoiceLang: String = "ru"
    private val audioPerm = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            beginHeadlessVoice(pendingVoiceLang)
        } else {
            emit("voice_error", JSONObject().put("message", "Нет разрешения на микрофон"))
        }
    }

    // ---- suppressing the recognizer's own start beep -------------------------------------------
    // The Google recognizer plays a loud chime when listening starts; the UI plays its own soft
    // cue instead. There is no API to disable the chime, so every stream it could use is silenced
    // for a short window around the start and then restored to exactly what it was.
    //
    // The previous version muted only STREAM_MUSIC/STREAM_NOTIFICATION with ADJUST_MUTE and
    // restored the moment onReadyForSpeech arrived — and the chime was still audible on a
    // Samsung S21. The likely reasons, all covered now:
    //  * the chime starts at/after onReadyForSpeech (or is a long two-tone), so restoring on
    //    "ready" unmuted its tail — the mute is now held ~800ms past ready;
    //  * on One UI the beep may go through STREAM_SYSTEM / STREAM_RING / STREAM_ALARM, which
    //    were left alone before — all five streams are silenced now;
    //  * ADJUST_MUTE does not reliably silence system sounds on Samsung — audible streams are
    //    set to volume 0 instead (STREAM_RING keeps ADJUST_MUTE: forcing its volume to 0 can
    //    flip the ringer mode to vibrate/silent on some OEMs), with ADJUST_MUTE as fallback
    //    when setStreamVolume is refused (e.g. DND without policy access);
    //  * the mute now starts BEFORE createSpeechRecognizer, in case binding to the recognition
    //    service already makes noise.
    // Original volume/mute state of every stream is recorded and restored exactly; a stream the
    // user had already muted or set to 0 is never touched. Restore is guaranteed on every path
    // (ready+delay, results, error, cancel, destroy, onPause, activity destroy) plus a timeout
    // failsafe, so the device is never left silent. TTS is never speaking while the recognizer
    // starts, and barge-in uses AudioRecord directly, so neither is affected by the window.
    // The same path serves the voice chat and composer dictation (both call beginHeadlessVoice).
    private enum class RecMuteHow { NONE, VOLUME, MUTE }
    private data class RecStreamState(val stream: Int, val volume: Int, val wasMuted: Boolean, val how: RecMuteHow)

    private val recMuteLock = Any()
    private var recMuteSaved: List<RecStreamState> = emptyList() // non-empty while WE hold the mute
    private var recMuteStartedAt = 0L
    private val recMuteTimeout = Runnable { restoreRecognizerMute("timeout") }
    private val recMuteReadyRestore = Runnable { restoreRecognizerMute("session end + 700ms") }

    private fun recStreamName(stream: Int): String = when (stream) {
        AudioManager.STREAM_MUSIC -> "MUSIC"
        AudioManager.STREAM_NOTIFICATION -> "NOTIFICATION"
        AudioManager.STREAM_SYSTEM -> "SYSTEM"
        AudioManager.STREAM_RING -> "RING"
        AudioManager.STREAM_ALARM -> "ALARM"
        else -> "stream$stream"
    }

    private fun muteRecognizerBeep() {
        synchronized(recMuteLock) {
            // Idempotent: a repeated start while already muted must not overwrite the record of
            // the original levels, or restore would "restore" our own silence.
            if (recMuteSaved.isNotEmpty()) {
                Log.i("OCM-VOICE", "recognizer mute already held, extending failsafe")
                ui.removeCallbacks(recMuteTimeout)
                ui.postDelayed(recMuteTimeout, 30000)
                return
            }
            val am = getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
            val saved = mutableListOf<RecStreamState>()
            for (stream in listOf(
                AudioManager.STREAM_MUSIC, AudioManager.STREAM_NOTIFICATION,
                AudioManager.STREAM_SYSTEM, AudioManager.STREAM_RING, AudioManager.STREAM_ALARM
            )) {
                var volume = -1
                var wasMuted = false
                var how = RecMuteHow.NONE
                try {
                    volume = am.getStreamVolume(stream)
                    wasMuted = am.isStreamMute(stream)
                    if (!wasMuted && volume > 0) {
                        how = if (stream == AudioManager.STREAM_RING) {
                            am.adjustStreamVolume(stream, AudioManager.ADJUST_MUTE, 0)
                            RecMuteHow.MUTE
                        } else try {
                            am.setStreamVolume(stream, 0, 0)
                            RecMuteHow.VOLUME
                        } catch (e: Exception) {
                            // e.g. SecurityException under DND: fall back to ADJUST_MUTE
                            Log.w("OCM-VOICE", "setStreamVolume(${recStreamName(stream)},0) refused (${e.message}), ADJUST_MUTE fallback")
                            am.adjustStreamVolume(stream, AudioManager.ADJUST_MUTE, 0)
                            RecMuteHow.MUTE
                        }
                    }
                } catch (e: Exception) {
                    how = RecMuteHow.NONE
                    Log.w("OCM-VOICE", "mute ${recStreamName(stream)} failed: ${e.message}")
                }
                saved.add(RecStreamState(stream, volume, wasMuted, how))
            }
            recMuteSaved = saved
            recMuteStartedAt = System.currentTimeMillis()
            Log.i("OCM-VOICE", "recognizer mute on: " + saved.joinToString(" ") {
                "${recStreamName(it.stream)} vol=${it.volume} muted=${it.wasMuted} how=${it.how}"
            })
            // Failsafe: if no callback ever arrives, never leave the device muted.
            ui.removeCallbacks(recMuteTimeout)
            ui.postDelayed(recMuteTimeout, 30000)
        }
    }

    /**
     * Ready arrived. The mute is NOT released here any more: the recognizer plays its second
     * chime when the user stops talking, so the silence now lasts for the whole session and is
     * released shortly after the final result/error (see [finishSpeechRec]).
     */
    private fun scheduleRecognizerMuteRestore() {
        synchronized(recMuteLock) {
            if (recMuteSaved.isEmpty()) return
            Log.i("OCM-VOICE", "recognizer ready after ${System.currentTimeMillis() - recMuteStartedAt}ms, mute held until the session ends")
            ui.removeCallbacks(recMuteReadyRestore)
            ui.removeCallbacks(recMuteTimeout)
            ui.postDelayed(recMuteTimeout, 30000)
        }
    }

    private fun restoreRecognizerMute(reason: String) {
        synchronized(recMuteLock) {
            if (recMuteSaved.isEmpty()) return
            val saved = recMuteSaved
            recMuteSaved = emptyList() // claim first: restore is idempotent, runs at most once
            ui.removeCallbacks(recMuteTimeout)
            ui.removeCallbacks(recMuteReadyRestore)
            val heldMs = System.currentTimeMillis() - recMuteStartedAt
            val am = getSystemService(Context.AUDIO_SERVICE) as? AudioManager
            if (am == null) {
                Log.w("OCM-VOICE", "recognizer mute restore ($reason): no AudioManager")
                return
            }
            for (st in saved) {
                if (st.how == RecMuteHow.NONE) continue
                try {
                    when (st.how) {
                        RecMuteHow.VOLUME ->
                            // Restore exactly the saved level, unless the user changed the
                            // volume during the window (then it is no longer 0: leave theirs).
                            if (am.getStreamVolume(st.stream) == 0 && !am.isStreamMute(st.stream)) {
                                am.setStreamVolume(st.stream, st.volume, 0)
                            } else {
                                Log.i("OCM-VOICE", "${recStreamName(st.stream)} changed during mute window (vol=${am.getStreamVolume(st.stream)} muted=${am.isStreamMute(st.stream)}), leaving as is")
                            }
                        RecMuteHow.MUTE ->
                            if (am.isStreamMute(st.stream)) am.adjustStreamVolume(st.stream, AudioManager.ADJUST_UNMUTE, 0)
                        RecMuteHow.NONE -> {}
                    }
                } catch (e: Exception) {
                    Log.w("OCM-VOICE", "restore ${recStreamName(st.stream)} failed: ${e.message}")
                }
            }
            Log.i("OCM-VOICE", "recognizer mute restored ($reason, held ${heldMs}ms): " + saved.joinToString(" ") {
                "${recStreamName(it.stream)} vol=${try { am.getStreamVolume(it.stream) } catch (_: Exception) { -1 }} muted=${try { am.isStreamMute(it.stream) } catch (_: Exception) { false }}"
            })
        }
    }

    private fun destroySpeechRec() {
        restoreRecognizerMute("destroy")
        try {
            speechRec?.stopListening()
            speechRec?.cancel()
            speechRec?.destroy()
        } catch (_: Exception) {}
        speechRec = null
    }

    /**
     * The recognizer session is over (results or error): destroy it right away instead of
     * keeping it alive until the next start. A lingering Google recognizer can hold audio
     * focus / communication mode and duck the TTS answer that follows.
     */
    private fun finishSpeechRec(rec: SpeechRecognizer) {
        // A late callback from a superseded session must not unmute the new session's start.
        // The end-of-input chime can still be playing: release the mute ~0.7 s after the session.
        if (speechRec === rec || speechRec == null) {
            ui.removeCallbacks(recMuteReadyRestore)
            ui.removeCallbacks(recMuteTimeout)
            ui.postDelayed(recMuteReadyRestore, 700)
            ui.postDelayed(recMuteTimeout, 2500)
        }
        if (speechRec === rec) {
            speechRec = null
            try { rec.destroy() } catch (_: Exception) {}
        }
    }

    private fun beginHeadlessVoice(lang: String) {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            emit("voice_error", JSONObject().put("message", "Распознавание речи недоступно на устройстве"))
            return
        }
        destroySpeechRec()
        // Silence first, then create: binding to the recognition service may
        // already make noise on some OEM builds, before startListening.
        muteRecognizerBeep()
        val rec = try {
            SpeechRecognizer.createSpeechRecognizer(this)
        } catch (e: Exception) {
            Log.e("OCM-VOICE", "createSpeechRecognizer failed", e)
            restoreRecognizerMute("create-failed")
            emit("voice_error", JSONObject().put("message", e.message ?: "Распознавание речи недоступно"))
            return
        }
        speechRec = rec
        rec.setRecognitionListener(object : RecognitionListener {
            // A superseded/destroyed session can still deliver late callbacks.
            // They must not emit into the new session (stale partials, a phantom
            // error that restarts listening) or touch its mute window.
            private fun stale(what: String): Boolean {
                if (speechRec === rec) return false
                Log.i("OCM-VOICE", "dropping stale recognizer callback: $what")
                return true
            }
            override fun onReadyForSpeech(params: Bundle?) {
                if (stale("ready")) return
                // Do NOT unmute yet: on the S21 the chime starts at/after ready
                // and restoring here let its tail through. Hold ~800ms more.
                scheduleRecognizerMuteRestore()
                emit("voice_state", JSONObject().put("state", "ready"))
            }
            override fun onBeginningOfSpeech() {
                if (stale("beginning")) return
                emit("voice_state", JSONObject().put("state", "listening"))
            }
            override fun onRmsChanged(rmsdB: Float) {
                if (speechRec !== rec) return
                val norm = ((rmsdB + 2f) / 12f).coerceIn(0f, 1f)
                emit("voice_rms", JSONObject().put("level", norm.toDouble()))
            }
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {
                if (stale("end")) return
                emit("voice_state", JSONObject().put("state", "processing"))
            }
            override fun onError(error: Int) {
                if (stale("error $error")) return
                val msg = when (error) {
                    SpeechRecognizer.ERROR_AUDIO -> "Ошибка микрофона"
                    SpeechRecognizer.ERROR_NO_MATCH -> "Речь не распознана"
                    SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "Тишина"
                    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Нет разрешения на микрофон"
                    SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "Нет сети для распознавания"
                    else -> "Ошибка распознавания ($error)"
                }
                Log.w("OCM-VOICE", "recognizer error $error: $msg")
                emit("voice_error", JSONObject().put("code", error).put("message", msg))
                finishSpeechRec(rec)
            }
            override fun onResults(results: Bundle?) {
                if (stale("results")) return
                val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: ""
                if (text.isNotEmpty()) {
                    emit("voice", JSONObject().put("text", text).put("final", true))
                }
                emit("voice_state", JSONObject().put("state", "done"))
                // Destroy before the answer is synthesized/spoken: release mic and audio focus.
                finishSpeechRec(rec)
            }
            override fun onPartialResults(partialResults: Bundle?) {
                if (speechRec !== rec) return
                val text = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: ""
                if (text.isNotEmpty()) {
                    emit("voice_partial", JSONObject().put("text", text))
                }
            }
            override fun onEvent(eventType: Int, params: Bundle?) {}
        })
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, if (lang == "en") "en-US" else "ru-RU")
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, packageName)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        }
        try {
            Log.i("OCM-VOICE", "startListening lang=$lang (mute held ${System.currentTimeMillis() - recMuteStartedAt}ms)")
            rec.startListening(intent)
        } catch (e: Exception) {
            Log.e("OCM-VOICE", "startListening failed", e)
            finishSpeechRec(rec)
            emit("voice_error", JSONObject().put("message", e.message ?: "Не удалось запустить микрофон"))
        }
    }

    private val warpEnabledAtLaunch by lazy { Runtime.warpEnabled(applicationContext) }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        lifecycleScope.launch(kotlinx.coroutines.Dispatchers.IO) {
            if (warpEnabledAtLaunch) ensureWarp()
        }
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        window.setFlags(
            android.view.WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
            android.view.WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED
        )
        // Unlock 90Hz / 120Hz / 144Hz high refresh rate display mode
        unlockHighRefreshRate()
        // Edge-to-edge: приложение рисуется под системными панелями и вырезом камеры,
        // отступы передаются в страницу CSS-переменными (--sai-t/--sai-b/--sai-l/--sai-r/--kb).
        window.statusBarColor = android.graphics.Color.TRANSPARENT
        window.navigationBarColor = android.graphics.Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isNavigationBarContrastEnforced = false
            window.isStatusBarContrastEnforced = false
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val cut = window.attributes
            cut.layoutInDisplayCutoutMode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R)
                android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
            else android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            window.attributes = cut
        }
        val dark0 = (Prefs.get(this, "darkTheme", "0") == "1")
        val bg0 = if (dark0) 0xFF0D0D10.toInt() else 0xFFF3F3F6.toInt()
        WindowCompat.getInsetsController(window, window.decorView)?.let { controller ->
            controller.isAppearanceLightStatusBars = !dark0
            controller.isAppearanceLightNavigationBars = !dark0
        }
        val root = FrameLayout(this).apply {
            setBackgroundColor(bg0)
            keepScreenOn = true
        }
        rootView = root
        var imeVisible = false
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, ins ->
            val bars = ins.getInsetsIgnoringVisibility(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val visible = ins.isVisible(WindowInsetsCompat.Type.ime())
            if (imeVisible != visible) {
                imeVisible = visible
                v.post { if (v.isAttachedToWindow) showSystemBars() }
            }
            val kb = if (visible) ins.getInsets(WindowInsetsCompat.Type.ime()).bottom else 0
            // IME уменьшает WebView; CSS учитывает лишь неперекрытую часть нижней панели.
            v.setPadding(0, 0, 0, kb)
            val dp = resources.displayMetrics.density
            lastInsets = JSONObject()
                .put("t", Math.round(bars.top / dp)).put("b", Math.round((bars.bottom - kb).coerceAtLeast(0) / dp))
                .put("l", Math.round(bars.left / dp)).put("r", Math.round(bars.right / dp)).put("kb", Math.round(kb / dp))
            pushInsets()
            WindowInsetsCompat.CONSUMED
        }
        web = WebView(this).apply {
            setBackgroundColor(bg0)
            // Never use LAYER_TYPE_HARDWARE on WebView as it disables Chromium direct GPU swapchain and caps FPS to 60
            setLayerType(View.LAYER_TYPE_NONE, null)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false   // клипы Лири без звука должны играть сами
            settings.allowFileAccess = false
            settings.setSupportZoom(false)
            overScrollMode = android.view.View.OVER_SCROLL_NEVER
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest): WebResourceResponse? {
                    val url = r.url
                    // Ключ моста положен только странице приложения: при каждой её загрузке он выдаётся заново.
                    if (r.isForMainFrame) {
                        gateKey = ""
                        gateArmed = url.host == "appassets.androidplatform.net" && url.path == "/assets/ui/index.html"
                    }
                    if (url.host == "appassets.androidplatform.net" && url.path == "/_media/") {
                        val rawPath = url.getQueryParameter("path") ?: ""
                        serveMediaFile(rawPath)?.let { return it }
                    }
                    if (url.host == "appassets.androidplatform.net" && url.path?.startsWith("/_preview/") == true) {
                        val relPath = url.path!!.removePrefix("/_preview/").ifEmpty { "index.html" }
                        val previewDir = File(cacheDir, "preview")
                        val file = File(previewDir, relPath)
                        if (file.exists() && file.isFile) {
                            val mime = when (file.extension.lowercase()) {
                                "html", "htm" -> "text/html"
                                "css" -> "text/css"
                                "js", "mjs" -> "application/javascript"
                                "json" -> "application/json"
                                "png" -> "image/png"
                                "jpg", "jpeg" -> "image/jpeg"
                                "svg" -> "image/svg+xml"
                                "webp" -> "image/webp"
                                "gif" -> "image/gif"
                                "ico" -> "image/x-icon"
                                "woff2" -> "font/woff2"
                                "woff" -> "font/woff"
                                "ttf" -> "font/ttf"
                                else -> "application/octet-stream"
                            }
                            val headers = mapOf(
                                "Access-Control-Allow-Origin" to "*",
                                "Cache-Control" to "no-cache, no-store, must-revalidate",
                                "Pragma" to "no-cache"
                            )
                            val body = if (mime == "text/html") withStorageShim(file.readText()).byteInputStream() else file.inputStream()
                            return WebResourceResponse(mime, "UTF-8", 200, "OK", headers, body)
                        }
                    }
                    return loader.shouldInterceptRequest(r.url)
                }
                override fun onPageFinished(v: WebView, url: String) {
                    webReady = true
                    flushIntents()
                    pendingPickedPath?.let { data ->
                        pendingPickedPath = null
                        emit("picked_path", data)
                    }
                }
                override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean {
                    if (!r.isForMainFrame) return false
                    val u = r.url
                    if (u.host == "appassets.androidplatform.net") return false
                    openExternal(u)
                    return true
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(w: WebView, cb: ValueCallback<Array<Uri>>, p: FileChooserParams): Boolean {
                    fileCb?.onReceiveValue(null); fileCb = cb
                    val intent = try {
                        val base = p.createIntent()
                        val types = p.acceptTypes
                        if (types.isNullOrEmpty() || types.any { it.contains(".md", ignoreCase = true) || it == "*/*" || it.contains("markdown", ignoreCase = true) }) {
                            base.type = "*/*"
                            base.putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("*/*"))
                        }
                        base
                    } catch (_: Exception) {
                        Intent(Intent.ACTION_GET_CONTENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE)
                            type = "*/*"
                        }
                    }
                    return try { chooser.launch(intent); true } catch (_: Exception) { fileCb = null; false }
                }
            }
            addJavascriptInterface(Gate(Bridge()), "OCG")
            loadUrl("https://appassets.androidplatform.net/assets/ui/index.html")
        }
        root.addView(web, FrameLayout.LayoutParams(-1, -1))
        setContentView(root)
        showSystemBars()
        checkOpenAppTrigger()

        onBackPressedDispatcher.addCallback(this) {
            web.evaluateJavascript("(window.OCM&&OCM.back&&OCM.back())===true") { r -> if (r != "true") moveTaskToBack(true) }
        }
        watch()
        handleWidgetIntent(intent)
        handleShareIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleWidgetIntent(intent)
        handleShareIntent(intent)
    }

    private fun handleShareIntent(intent: Intent?) {
        if (intent == null) return
        val action = intent.action
        if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE && action != Intent.ACTION_PROCESS_TEXT) return
        val text = intent.getStringExtra(Intent.EXTRA_TEXT)
            ?: intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)?.toString()
            ?: ""
        val uris = ArrayList<Uri>()
        if (action == Intent.ACTION_SEND_MULTIPLE) {
            intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)?.let { uris.addAll(it) }
        } else {
            @Suppress("DEPRECATION")
            intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)?.let { uris.add(it) }
        }
        if (text.isBlank() && uris.isEmpty()) return
        thread {
            val files = ArrayList<JSONObject>()
            for (u in uris.take(8)) {
                try {
                    val cr = contentResolver
                    val mime = cr.getType(u) ?: "application/octet-stream"
                    val bytes = cr.openInputStream(u)?.use { readLimited(it, 8 * 1024 * 1024) } ?: continue
                    val name = queryName(u) ?: ("shared-" + System.currentTimeMillis())
                    files.add(JSONObject()
                        .put("mime", mime)
                        .put("filename", name)
                        .put("data", Base64.encodeToString(bytes, Base64.NO_WRAP)))
                } catch (_: Exception) {}
            }
            if (text.isBlank() && files.isEmpty()) return@thread
            ui.postDelayed({
                val o = JSONObject().put("text", text)
                if (files.isNotEmpty()) {
                    val arr = org.json.JSONArray()
                    files.forEach { arr.put(it) }
                    o.put("files", arr)
                }
                ui.postDelayed({
                    if (uiReady) emit("share", o) else synchronized(pendingShares) { pendingShares.add(o) }
                    // cold start: the page script may still be loading — retry after handshake
                    ui.postDelayed({ flushShares() }, 4000)
                }, 300)
            }, 150)
        }
    }

    private fun readLimited(input: java.io.InputStream, limit: Int): ByteArray? {
        val out = java.io.ByteArrayOutputStream()
        val buf = ByteArray(8192)
        while (true) {
            val n = input.read(buf, 0, minOf(buf.size, limit - out.size() + 1))
            if (n < 0) return out.toByteArray()
            if (out.size() + n > limit) return null
            out.write(buf, 0, n)
        }
    }

    private fun queryName(uri: Uri): String? = try {
        contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst() && !c.isNull(0)) c.getString(0) else null
        } ?: uri.lastPathSegment
    } catch (_: Exception) { uri.lastPathSegment }

    private fun handleWidgetIntent(intent: Intent?) {
        val act = intent?.getStringExtra("widget_action") ?: return
        val target = intent.getStringExtra("widget_target") ?: ""
        val sessionId = intent.getStringExtra("widget_session") ?: ""
        if (act == "voice") {
            ui.postDelayed({
                emit("widget_action", JSONObject().put("action", "voice"))
            }, 300)
            return
        }
        val payload = JSONObject().put("action", act).put("target", target).put("session", sessionId)
        synchronized(pendingIntents) { pendingIntents.add(payload) }
        flushIntents()
        ui.postDelayed({ flushIntents() }, 2500)
        ui.postDelayed({ flushIntents() }, 6000)
    }

    private fun flushIntents() {
        if (!uiReady) return
        val list = synchronized(pendingIntents) { val c = pendingIntents.toList(); pendingIntents.clear(); c }
        list.forEach { emit("widget_action", it) }
    }
    private fun flushShares() {
        if (!uiReady) return
        val list = synchronized(pendingShares) { val c = pendingShares.toList(); pendingShares.clear(); c }
        list.forEach { emit("share", it) }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        unlockHighRefreshRate()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) { unlockHighRefreshRate(); showSystemBars() }
    }

    private fun showSystemBars() {
        window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_FULLSCREEN)
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_DEFAULT
        controller.show(WindowInsetsCompat.Type.systemBars())
        if (::rootView.isInitialized) ViewCompat.requestApplyInsets(rootView)
    }

    private fun pushInsets() {
        if (!::web.isInitialized) return
        val d = lastInsets
        runOnUiThread {
            web.evaluateJavascript("window.OCM&&OCM.setInsets&&OCM.setInsets($d)", null)
        }
    }

    override fun onResume() {
        super.onResume()
        showSystemBars()
        unlockHighRefreshRate()
        emit("perms", JSONObject())
    }

    override fun onPause() {
        super.onPause()
        // If the app is backgrounded inside the recognizer mute window, give
        // the volume back now instead of relying on the timeout alone.
        restoreRecognizerMute("pause")
    }

    private fun unlockHighRefreshRate() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val lp = window.attributes
                lp.preferredRefreshRate = 120f
                if (Build.VERSION.SDK_INT >= 34) {
                    try {
                        lp.javaClass.getField("preferredMinDisplayRefreshRate").setFloat(lp, 90f)
                        lp.javaClass.getField("preferredMaxDisplayRefreshRate").setFloat(lp, 144f)
                    } catch (_: Throwable) {}
                }
                val disp = display ?: (getSystemService(Context.DISPLAY_SERVICE) as? android.hardware.display.DisplayManager)?.getDisplay(android.view.Display.DEFAULT_DISPLAY)
                val cur = disp?.mode
                val modes = disp?.supportedModes?.filter { cur == null || (it.physicalWidth == cur.physicalWidth && it.physicalHeight == cur.physicalHeight) }
                val maxMode = modes?.maxByOrNull { it.refreshRate }
                if (maxMode != null && maxMode.refreshRate >= 90f) {
                    lp.preferredDisplayModeId = maxMode.modeId
                }
                window.attributes = lp
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                @Suppress("DEPRECATION")
                val modes = windowManager.defaultDisplay?.supportedModes
                val maxMode = modes?.maxByOrNull { it.refreshRate }
                if (maxMode != null && maxMode.refreshRate >= 90f) {
                    val lp = window.attributes
                    lp.preferredDisplayModeId = maxMode.modeId
                    window.attributes = lp
                }
            }
        } catch (_: Exception) {}
    }

    override fun onDestroy() {
        webReady = false
        networkEvents.shutdownNow()
        stopModel()
        // Never leave the notification gate stuck on if the activity dies with the chat open.
        Notifier.setVoiceChatActive(this, false)
        destroySpeechRec()
        try { voiceRec?.release() } catch (_: Exception) {}
        voiceRec = null
        ui.removeCallbacksAndMessages(null)
        try { fileCb?.onReceiveValue(null) } catch (_: Exception) {}
        fileCb = null
        Net.sseStop()
        synchronized(warpListenerLock) {
            if (warpReady) WarpManager.setOnChange(null)
        }
        try { (web.parent as? android.view.ViewGroup)?.removeView(web) } catch (_: Exception) {}
        web.destroy()
        super.onDestroy()
    }

    private fun checkpointRepo(dir: String): String {
        val h = java.security.MessageDigest.getInstance("SHA-256").digest(dir.toByteArray())
            .joinToString("") { "%02x".format(it) }.take(16)
        return "/root/.ocm/checkpoints/p-" + h
    }

    private fun openExternal(u: Uri) {
        if (u.scheme in listOf("http", "https", "tg")) try { startActivity(Intent(Intent.ACTION_VIEW, u)) } catch (_: Exception) {}
    }

    // Every bridge event goes through here. SSE deltas are coalesced by the UI-side render
    // throttling (see render.js), not by reordering the event queue: batching here broke the strict
    // order between "http" replies and "sse" data, which left promise callbacks unresolved and made
    // the app look disconnected from the local server.
    private val networkEvents = java.util.concurrent.Executors.newSingleThreadExecutor()

    private fun eventScript(name: String, data: JSONObject) =
        "window.OCEvent&&window.OCEvent(" + JSONObject.quote(name) + "," + data + ")"

    fun emit(name: String, data: JSONObject) {
        if (!webReady) {
            if (name == "picked_path") pendingPickedPath = JSONObject(data.toString())
            return
        }
        if (name == "http" || name == "sse" || name == "exthttp" || name == "ws") {
            try {
                networkEvents.execute {
                    val script = eventScript(name, data)
                    // Use the handler cleared in onDestroy, keeping one FIFO post per event.
                    if (webReady) ui.post { deliver(script) }
                }
            } catch (_: java.util.concurrent.RejectedExecutionException) { /* destroyed */ }
        } else deliver(eventScript(name, data))
    }

    private fun deliver(script: String) {
        runOnUiThread {
            if (!webReady) return@runOnUiThread
            try {
                web.evaluateJavascript(script, null)
            } catch (_: Exception) {}
        }
    }

    /** Tells the UI when the server comes up or goes down. */
    private fun watch() {
        val r = ServerState.ready
        if (r != lastReady) {
            lastReady = r
            emit("server", JSONObject().put("ready", r))
            if (r) emit("ready", JSONObject())
        }
        val e = ServerState.error
        if (!r && e != null && e != lastErr) { lastErr = e; emit("boot", JSONObject().put("error", e)) }
        if (e == null) lastErr = null
        ui.postDelayed({ watch() }, 1000)
    }

    private fun uid() = Prefs.get(this, "uid")

    /** A fresh random identity for a guest profile: unique uid, nickname and password.
     *  Every guest gets their own profile with their own chats, keys and free-quota bucket;
     *  nobody sits on a shared "local" account anymore. */
    private fun randomGuest() {
        val rnd = java.security.SecureRandom()
        fun hex(n: Int) = ByteArray(n).also { rnd.nextBytes(it) }.joinToString("") { "%02x".format(it) }
        val nickChars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        val nick = "Гость-" + (1..4).map { nickChars[rnd.nextInt(nickChars.length)] }.joinToString("")
        val pwChars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
        val pw = (1..16).map { pwChars[rnd.nextInt(pwChars.length)] }.joinToString("")
        val gu = "g" + hex(5)
        val em = "guest-" + hex(4) + "@device.local"
        Prefs.put(this, "uid", gu)
        Prefs.put(this, "email", em)
        Prefs.put(this, "name", nick)
        Prefs.put(this, "guestpw", pw)
        Prefs.put(this, "guest", "1")
        // remembered separately, so "continue as guest" returns to the same profile after a sign-out
        Prefs.put(this, "guestuid", gu)
        Prefs.put(this, "guestemail", em)
        Prefs.put(this, "guestname", nick)
    }

    /** Local data dir key. Never empty after this call: the existing profile or a fresh random guest. */
    private fun ensureUid(): String {
        val u = uid()
        if (u.isNotEmpty()) return u
        randomGuest()
        return uid()
    }

    private fun perms() = JSONObject().apply {
        put("notifications", Build.VERSION.SDK_INT < 33 ||
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)
        put("microphone", checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED)
        put("files", if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) Environment.isExternalStorageManager()
            else checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED)
        put("install", packageManager.canRequestPackageInstalls())
        put("battery", (getSystemService(POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(packageName))
    }

    private fun flags() = JSONObject().apply {
        for (k in FLAG_KEYS) put(k, Prefs.flag(this@MainActivity, k, k != "noseccomp"))
    }

    private fun cfgFile(): File {
        val dir = File(Runtime.home(this, ensureUid()), ".config/opencode").apply { mkdirs() }
        val jsonc = File(dir, "opencode.jsonc")
        val json = File(dir, "opencode.json")
        if (jsonc.exists()) {
            if (!json.exists()) {
                try { jsonc.copyTo(json, overwrite = true) } catch (_: Exception) {}
            }
            try { jsonc.delete() } catch (_: Exception) {}
        }
        return json
    }

    // ---------- Google sign-in ----------

    private fun doSignIn() {
        if (BuildConfig.GOOGLE_WEB_CLIENT_ID.isEmpty()) {
            // no Google client configured: a random guest profile instead of the old shared "local" one
            if (uid().isEmpty() || Prefs.get(this, "guest") == "1") randomGuest()
            emit("signin", JSONObject().put("ok", true).put("fallback", true)); return
        }
        val opt = GetGoogleIdOption.Builder()
            .setFilterByAuthorizedAccounts(false)
            .setServerClientId(BuildConfig.GOOGLE_WEB_CLIENT_ID)
            .setAutoSelectEnabled(true)
            .build()
        val req = GetCredentialRequest.Builder().addCredentialOption(opt).build()
        lifecycleScope.launch {
            try {
                val cred = CredentialManager.create(this@MainActivity).getCredential(this@MainActivity, req).credential
                if (cred is CustomCredential && cred.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
                    val g = GoogleIdTokenCredential.createFrom(cred.data)
                    val sub = JSONObject(String(Base64.decode(g.idToken.split(".")[1], Base64.URL_SAFE))).getString("sub")
                    // one private folder per Google account; the hash cannot be reversed to the account id
                    val uid = MessageDigest.getInstance("SHA-256").digest(sub.toByteArray())
                        .joinToString("") { "%02x".format(it) }.take(24)
                    Prefs.put(this@MainActivity, "uid", uid)
                    Prefs.put(this@MainActivity, "email", g.id)
                    Prefs.put(this@MainActivity, "name", g.displayName ?: g.id)
                    Prefs.put(this@MainActivity, "guest", ""); Prefs.put(this@MainActivity, "guestpw", "")
                    emit("signin", JSONObject().put("ok", true))
                } else emit("signin", JSONObject().put("ok", false).put("error", "Unsupported credential"))
            } catch (e: Exception) {
                emit("signin", JSONObject().put("ok", false).put("error", e.message ?: "Sign-in cancelled"))
            }
        }
    }

    // ---------- uploads: AGENTS.md, agents, commands, plugins ----------

    private fun onPicked(uri: Uri?) {
        val kind = pendingKind ?: return
        pendingKind = null
        if (uri == null) return
        thread {
            try {
                val raw = contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                    ?.use { if (it.moveToFirst()) it.getString(0) else null } ?: "file.md"
                if (kind == "wgconf") {
                    try {
                        val bytes = (contentResolver.openInputStream(uri)
                            ?: throw IllegalStateException("Config file is no longer available")).use { readLimited(it, 131_072) }
                        if (bytes == null) {
                            emit("picked_wg", JSONObject().put("ok", false).put("message", "Config file too large"))
                            return@thread
                        }
                        val text = String(bytes, Charsets.UTF_8)
                        val res = WarpManager.importWgConfig(this, raw.removeSuffix(".conf"), text)
                        emit("picked_wg", JSONObject(res))
                    } catch (e: Exception) {
                        emit("picked_wg", JSONObject().put("ok", false).put("message", e.message ?: "import failed"))
                    }
                    return@thread
                }
                var name = raw.replace(Regex("[^A-Za-z0-9._-]"), "_")
                val cfg = File(Runtime.home(this, uid()), ".config/opencode")
                val dest = when (kind) {
                    "rules" -> File(cfg, "AGENTS.md")
                    "project" -> File(Runtime.hostPath(this, uid(), pendingDir.ifEmpty { "/root" }), "AGENTS.md")
                    "plugin" -> File(File(cfg, "plugins"), name)
                    "skill" -> File(File(cfg, "skills"), name)
                    else -> {
                        if (!name.endsWith(".md")) name += ".md"
                        File(File(cfg, if (kind == "command") "commands" else "agents"), name)
                    }
                }
                dest.parentFile?.mkdirs()
                (contentResolver.openInputStream(uri)
                    ?: throw IllegalStateException("Selected file is no longer available")).use { i ->
                    dest.outputStream().use { o -> i.copyTo(o) }
                }
                emit("picked", JSONObject().put("ok", true).put("file", dest.name).put("kind", kind))
            } catch (e: Exception) {
                emit("picked", JSONObject().put("ok", false).put("error", e.message ?: "failed"))
            }
        }
    }

    // ---------- attach a file by real path (no base64 upload) ----------

    private fun queryDisplayName(uri: Uri): String? =
        contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
            ?.use { if (it.moveToFirst()) it.getString(0) else null }

    private fun querySize(uri: Uri): Long =
        contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)
            ?.use { if (it.moveToFirst() && !it.isNull(0)) it.getLong(0) else -1L } ?: -1L

    private fun externalGuestPath(f: File): String? {
        val root = Environment.getExternalStorageDirectory().absolutePath
        val p = f.absolutePath
        return when {
            p == root -> "/sdcard"
            p.startsWith("$root/") -> "/sdcard" + p.removePrefix(root)
            else -> null
        }
    }

    private fun resolveDocumentPath(uri: Uri): File? {
        if (uri.scheme == "file") return uri.path?.let { File(it) }
        return try {
            val id = DocumentsContract.getDocumentId(uri)
            when {
                uri.authority == "com.android.externalstorage.documents" -> {
                    val parts = id.split(":", limit = 2)
                    if (parts.size != 2) return null
                    val base = if (parts[0].equals("primary", true)) Environment.getExternalStorageDirectory()
                    else File("/storage/${parts[0]}")
                    File(base, parts[1])
                }
                id.startsWith("raw:") -> File(id.removePrefix("raw:"))
                else -> null
            }
        } catch (_: Exception) { null }
    }

    private fun uniqueDest(dir: File, name: String): File {
        val safe = name.replace(Regex("[^A-Za-z0-9._-]"), "_").ifBlank { "file" }
        var f = File(dir, safe)
        if (!f.exists()) return f
        val dot = safe.lastIndexOf('.')
        val base = if (dot > 0) safe.substring(0, dot) else safe
        val ext = if (dot > 0) safe.substring(dot) else ""
        var i = 1
        while (true) { f = File(dir, "$base-$i$ext"); if (!f.exists()) return f; i++ }
    }

    private fun onPathPicked(uri: Uri?) {
        if (uri == null) return
        thread {
            try {
                val name = queryDisplayName(uri) ?: "file"
                val size = querySize(uri)
                if (size > 200L * 1024 * 1024) {
                    emit("picked_path", JSONObject().put("ok", false).put("error", "File is larger than 200 MB"))
                    return@thread
                }
                val real = resolveDocumentPath(uri)
                val guest = real?.let { externalGuestPath(it) }
                if (guest != null && real != null && real.canRead()) {
                    emit("picked_path", JSONObject().put("ok", true).put("path", guest)
                        .put("name", name).put("size", size).put("copied", false))
                    return@thread
                }
                val dir = Runtime.hostPath(this, uid(), "/root/attachments").apply { mkdirs() }
                val dest = uniqueDest(dir, name)
                contentResolver.openInputStream(uri)!!.use { i -> dest.outputStream().use { o -> i.copyTo(o) } }
                emit("picked_path", JSONObject().put("ok", true)
                    .put("path", "/root/attachments/${dest.name}")
                    .put("name", dest.name).put("size", dest.length()).put("copied", true))
            } catch (e: Exception) {
                emit("picked_path", JSONObject().put("ok", false).put("error", e.message ?: "failed"))
            }
        }
    }

    /** Native photo picker: reads the chosen image directly instead of relying on WebView FileReader. */
    private fun onImagePicked(uri: Uri?) {
        if (uri == null) return
        thread {
            try {
                val name = queryDisplayName(uri) ?: "image"
                val mime = contentResolver.getType(uri) ?: when {
                    name.endsWith(".png", true) -> "image/png"
                    name.endsWith(".webp", true) -> "image/webp"
                    name.endsWith(".gif", true) -> "image/gif"
                    else -> "image/jpeg"
                }
                val bytes = contentResolver.openInputStream(uri)?.use { readLimited(it, 8 * 1024 * 1024) }
                    ?: throw IllegalStateException("Изображение больше 8 МБ")
                if (bytes.isEmpty()) throw IllegalStateException("Пустой файл")
                emit("picked_image", JSONObject().put("ok", true).put("name", name).put("mime", mime)
                    .put("size", bytes.size).put("data", Base64.encodeToString(bytes, Base64.NO_WRAP)))
            } catch (e: Exception) {
                emit("picked_image", JSONObject().put("ok", false).put("error", e.message ?: "Не удалось открыть изображение"))
            }
        }
    }

    // ---------- OpenApp & Web Preview helpers ----------

    private fun checkOpenAppTrigger() {
        try {
            val root = Runtime.rootfs(this)
            val home = Runtime.home(this, uid())
            val appFiles = listOf(
                File(root, "tmp/.openapp"),
                File(home, ".openapp"),
                File(home, "tmp/.openapp")
            )
            for (f in appFiles) {
                if (f.exists()) {
                    val app = f.readText().trim()
                    f.delete()
                    if (app.isNotEmpty()) {
                        ui.post { launchApp(app) }
                        break
                    }
                }
            }

            val prevFiles = listOf(
                File(root, "tmp/.openpreview"),
                File(home, ".openpreview"),
                File(home, "tmp/.openpreview")
            )
            for (f in prevFiles) {
                if (f.exists()) {
                    val path = f.readText().trim()
                    prevFiles.forEach { runCatching { it.delete() } }
                    ui.post {
                        val url = prepareWebPreview(path)
                        emit("preview", JSONObject().put("path", path).put("url", url))
                    }
                    break
                }
            }
        } catch (_: Exception) {}
        ui.postDelayed({ checkOpenAppTrigger() }, 250)
    }

    fun launchApp(target: String): Boolean {
        val t = target.trim()
        if (t.isEmpty()) return false
        val pm = packageManager
        val lower = t.lowercase()

        // 1. Direct Package Launch via known aliases
        val known = mapOf(
            "telegram" to listOf("org.telegram.messenger", "org.telegram.messenger.web", "org.thunderdog.challegram", "org.telegram.plus"),
            "телеграм" to listOf("org.telegram.messenger", "org.telegram.messenger.web", "org.thunderdog.challegram", "org.telegram.plus"),
            "телега" to listOf("org.telegram.messenger", "org.thunderdog.challegram"),
            "tg" to listOf("org.telegram.messenger", "org.thunderdog.challegram"),
            "тг" to listOf("org.telegram.messenger", "org.thunderdog.challegram"),
            "vk" to listOf("com.vkontakte.android", "com.vk.im"),
            "вк" to listOf("com.vkontakte.android", "com.vk.im"),
            "вконтакте" to listOf("com.vkontakte.android", "com.vk.im"),
            "youtube" to listOf("com.google.android.youtube"),
            "ютуб" to listOf("com.google.android.youtube"),
            "chrome" to listOf("com.android.chrome"),
            "хром" to listOf("com.android.chrome"),
            "browser" to listOf("com.android.chrome", "org.mozilla.firefox", "com.opera.browser"),
            "браузер" to listOf("com.android.chrome", "org.mozilla.firefox"),
            "github" to listOf("com.github.android"),
            "гитхаб" to listOf("com.github.android"),
            "settings" to listOf("com.android.settings"),
            "настройки" to listOf("com.android.settings"),
            "камера" to listOf("com.android.camera", "com.google.android.GoogleCamera"),
            "camera" to listOf("com.android.camera", "com.google.android.GoogleCamera"),
            "галерея" to listOf("com.google.android.apps.photos", "com.android.gallery3d"),
            "photos" to listOf("com.google.android.apps.photos"),
            "фото" to listOf("com.google.android.apps.photos"),
            "диск" to listOf("com.google.android.apps.docs"),
            "файлы" to listOf("com.google.android.documentsui", "com.android.documentsui"),
            "files" to listOf("com.google.android.documentsui", "com.android.documentsui"),
            "проводник" to listOf("com.google.android.documentsui", "com.android.documentsui"),
            "whatsapp" to listOf("com.whatsapp"),
            "ватсап" to listOf("com.whatsapp"),
            "вацап" to listOf("com.whatsapp"),
            "калькулятор" to listOf("com.google.android.calculator", "com.android.calculator2"),
            "calculator" to listOf("com.google.android.calculator", "com.android.calculator2"),
            "музыка" to listOf("com.google.android.apps.youtube.music", "ru.yandex.music"),
            "music" to listOf("com.google.android.apps.youtube.music", "ru.yandex.music"),
            "яндекс" to listOf("ru.yandex.searchplugin")
        )
        val candidates = known[lower] ?: listOf(t)
        for (pkg in candidates) {
            try {
                val launchIntent = pm.getLaunchIntentForPackage(pkg)
                if (launchIntent != null) {
                    launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    runOnUiThread {
                        try {
                            startActivity(launchIntent)
                            Toast.makeText(this@MainActivity, "Запуск: $t", Toast.LENGTH_SHORT).show()
                        } catch (e: Exception) {
                            Toast.makeText(this@MainActivity, "Ошибка запуска $t: ${e.message}", Toast.LENGTH_SHORT).show()
                        }
                    }
                    return true
                }
            } catch (_: Exception) {}
        }

        // 2. Fallback to Intent URI or Category actions
        val fallbackIntents = when {
            lower in listOf("telegram", "телеграм", "телега", "tg", "тг") ->
                listOf(Intent(Intent.ACTION_VIEW, Uri.parse("tg://resolve")), Intent(Intent.ACTION_VIEW, Uri.parse("https://t.me/")))
            lower in listOf("youtube", "ютуб") ->
                listOf(Intent(Intent.ACTION_VIEW, Uri.parse("vnd.youtube:")), Intent(Intent.ACTION_VIEW, Uri.parse("https://www.youtube.com/")))
            lower in listOf("vk", "вк", "вконтакте") ->
                listOf(Intent(Intent.ACTION_VIEW, Uri.parse("vk://vk.com")), Intent(Intent.ACTION_VIEW, Uri.parse("https://vk.com/")))
            lower in listOf("whatsapp", "ватсап", "вацап") ->
                listOf(Intent(Intent.ACTION_VIEW, Uri.parse("whatsapp://send")))
            lower in listOf("chrome", "хром", "browser", "браузер") ->
                listOf(Intent(Intent.ACTION_VIEW, Uri.parse("https://google.com")))
            lower in listOf("settings", "настройки") ->
                listOf(Intent(android.provider.Settings.ACTION_SETTINGS))
            lower in listOf("калькулятор", "calculator") ->
                listOf(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_APP_CALCULATOR))
            lower in listOf("музыка", "music") ->
                listOf(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_APP_MUSIC))
            lower in listOf("камера", "camera") ->
                listOf(Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE))
            lower in listOf("фото", "photos", "галерея") ->
                listOf(Intent(Intent.ACTION_VIEW).setType("image/*"))
            lower in listOf("файлы", "files", "проводник") ->
                listOf(Intent(Intent.ACTION_VIEW).setType("*/*"))
            else -> emptyList()
        }
        for (fi in fallbackIntents) {
            try {
                fi.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                runOnUiThread {
                    try {
                        startActivity(fi)
                        Toast.makeText(this@MainActivity, "Запуск: $t", Toast.LENGTH_SHORT).show()
                    } catch (_: Exception) {}
                }
                return true
            } catch (_: Exception) {}
        }

        // 3. Search all installed applications by label / name
        try {
            val apps = pm.getInstalledApplications(PackageManager.GET_META_DATA)
            for (info in apps) {
                val label = pm.getApplicationLabel(info).toString().lowercase()
                if (label == lower || label.contains(lower) || info.packageName.lowercase().contains(lower)) {
                    val launchIntent = pm.getLaunchIntentForPackage(info.packageName)
                    if (launchIntent != null) {
                        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        runOnUiThread {
                            try {
                                startActivity(launchIntent)
                                Toast.makeText(this@MainActivity, "Запуск: ${pm.getApplicationLabel(info)}", Toast.LENGTH_SHORT).show()
                            } catch (_: Exception) {}
                        }
                        return true
                    }
                }
            }
        } catch (_: Exception) {}

        if (t.contains("://")) {
            runOnUiThread { openExternal(Uri.parse(t)) }
            return true
        }
        runOnUiThread {
            Toast.makeText(this@MainActivity, "Приложение «$t» не найдено", Toast.LENGTH_SHORT).show()
        }
        return false
    }

    private fun prepareWebPreview(path: String): String {
        val u = uid()
        val p = path.trim()
        val candidate = File(p)
        val target: File = when {
            candidate.isAbsolute && candidate.exists() -> candidate
            p.startsWith("/storage/") -> File(p)
            p.isEmpty() || p == "." || p == "./" -> Runtime.hostPath(this, u, "/root")
            else -> Runtime.hostPath(this, u, if (p.startsWith("/")) p else "/root/$p")
        }

        val previewDir = File(cacheDir, "preview").apply {
            mkdirs()
            listFiles()?.forEach { it.deleteRecursively() }
        }

        var actualTarget = target
        val rootDir = Runtime.hostPath(this, u, "/root")

        // Auto-discover existing HTML if target does not exist or is a directory without index.html
        val needsDiscovery = (!actualTarget.exists()) || (actualTarget.isDirectory && !File(actualTarget, "index.html").exists())
        if (needsDiscovery) {
            val searchDir = if (actualTarget.isDirectory && actualTarget.exists()) actualTarget
                else actualTarget.parentFile?.takeIf { it.exists() && it.isDirectory } ?: rootDir
            if (searchDir.exists() && searchDir.isDirectory) {
                val candidateHtml = searchDir.walkTopDown().maxDepth(4)
                    .filter { f ->
                        f.isFile && (f.extension.equals("html", true) || f.extension.equals("htm", true))
                            && !f.path.contains("/.")
                    }
                    .maxByOrNull { it.lastModified() }
                if (candidateHtml != null) {
                    actualTarget = candidateHtml
                }
            }
        }

        var baseDir = if (actualTarget.isDirectory) actualTarget else actualTarget.parentFile ?: actualTarget
        var entryName = if (actualTarget.isFile) actualTarget.name else "index.html"

        if (baseDir.exists() && baseDir.isDirectory) {

            // Copy web files
            baseDir.walkTopDown().maxDepth(4).forEach { f ->
                val rel = f.relativeTo(baseDir).path
                if (rel.isNotEmpty()) {
                    val dest = File(previewDir, rel)
                    if (f.isDirectory) {
                        dest.mkdirs()
                    } else if (f.isFile && f.length() < 12_000_000) {
                        dest.parentFile?.mkdirs()
                        f.copyTo(dest, true)
                    }
                }
            }
        } else if (target.isFile) {
            target.copyTo(File(previewDir, entryName), true)
        }

        // If index.html still doesn't exist, create an interactive HUD directory preview
        val entryFile = File(previewDir, entryName)
        if (!entryFile.exists()) {
            val fileListHtml = StringBuilder()
            previewDir.listFiles()?.forEach { f ->
                val isH = f.name.endsWith(".html") || f.name.endsWith(".htm")
                val isImg = listOf("png", "jpg", "jpeg", "webp", "gif", "svg").any { f.name.endsWith(it, true) }
                fileListHtml.append("""
                    <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid #27272a;">
                        <span style="font-family:monospace;color:#e4e4e7;">${f.name}</span>
                        ${if (isH) "<a href=\"${f.name}\" style=\"color:#a1a1aa;text-decoration:none;font-weight:600;\">Открыть</a>" else if (isImg) "<a href=\"${f.name}\" style=\"color:#a1a1aa;text-decoration:none;\">Изображение</a>" else "<span style=\"color:#71717a;\">${f.length() / 1024} KB</span>"}
                    </div>
                """.trimIndent())
            }
            entryFile.writeText("""
                <!DOCTYPE html>
                <html>
                <head>
                    <meta charset="utf-8">
                    <meta name="viewport" content="width=device-width, initial-scale=1">
                    <title>OpenCode Web Preview</title>
                    <style>
                        body { background: #0d0d0f; color: #f4f4f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 24px; margin: 0; }
                        .card { max-width: 540px; margin: 20px auto; background: #141417; border: 1px solid #27272a; border-radius: 14px; overflow: hidden; box-shadow: 0 10px 30px rgba(0,0,0,0.5); }
                        .hdr { padding: 16px; border-bottom: 1px solid #27272a; display: flex; align-items: center; gap: 10px; }
                        h2 { margin: 0; font-size: 16px; color: #e4e4e7; display: flex; align-items: center; gap: 8px; }
                        p { color: #a1a1aa; font-size: 13px; margin: 6px 0 0; }
                    </style>
                </head>
                <body>
                    <div class="card">
                        <div class="hdr">
                            <div>
                                <h2>
                                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#a1a1aa" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 010 20M12 2a15 15 0 000 20"/></svg>
                                    Встроенный веб-предпросмотр
                                </h2>
                                <p>Проект: ${target.name}</p>
                            </div>
                        </div>
                        <div>
                            ${if (fileListHtml.isNotEmpty()) fileListHtml.toString() else "<div style='padding:24px;text-align:center;color:#71717a;'>В этой папке пока нет файлов проекта.<br>Создайте <b>index.html</b> или напишите агенту.</div>"}
                        </div>
                    </div>
                </body>
                </html>
            """.trimIndent())
        }

        return "https://appassets.androidplatform.net/_preview/$entryName"
    }

    // ---------- JS bridge ----------

    @Volatile private var modelProcess: Process? = null
    private val modelGeneration = java.util.concurrent.atomic.AtomicInteger()

    private fun stopModel() {
        modelGeneration.incrementAndGet()
        modelProcess?.destroy()
        modelProcess = null
    }

    @Volatile private var gateKey = ""
    @Volatile private var gateArmed = false

    /**
     * addJavascriptInterface отдаёт объект всем фреймам, включая предпросмотр чужих страниц.
     * Поэтому наружу смотрит только этот шлюз: без ключа страницы приложения вызвать мост нельзя.
     */
    inner class Gate(private val target: Bridge) {
        private val warpMethodNames = listOf(
            "warpStatus", "warpRefreshGeo", "warpSetConfig", "warpRotate",
            "warpClearBurned", "warpImportWg", "warpSelectWg", "warpDeleteWg"
        )
        private val targetClass = target.javaClass
        private val methods = targetClass.methods
            .filter { it.isAnnotationPresent(JavascriptInterface::class.java) }
            .associateBy { it.name }

        /**
         * WARP вызывается напрямую, без рефлексии и без опоры на аннотации.
         * Методы WARP объявлены в MainActivity, а не в Bridge: рефлексия по
         * Bridge::class.java их не находила, поэтому мост считался недоступным.
         */
        private fun warpCall(name: String, args: org.json.JSONArray): Any? = when (name) {
            "warpStatus" -> this@MainActivity.warpStatus()
            "warpRefreshGeo" -> { this@MainActivity.warpRefreshGeo(); null }
            "warpSetConfig" -> { this@MainActivity.warpSetConfig(args.optString(0)); null }
            "warpRotate" -> { this@MainActivity.warpRotate(args.optString(0)); null }
            "warpClearBurned" -> this@MainActivity.warpClearBurned()
            "warpImportWg" -> this@MainActivity.warpImportWg(args.optString(0), args.optString(1))
            "warpSelectWg" -> this@MainActivity.warpSelectWg(args.optString(0))
            "warpDeleteWg" -> this@MainActivity.warpDeleteWg(args.optString(0))
            else -> null
        }

        @JavascriptInterface fun claim(): String {
            if (!gateArmed) return ""
            gateArmed = false
            gateKey = java.util.UUID.randomUUID().toString()
            val names = (methods.keys + warpMethodNames).distinct()
            return JSONObject().put("key", gateKey).put("methods", org.json.JSONArray(names)).toString()
        }

        @JavascriptInterface fun run(key: String, name: String, args: String): String {
            if (gateKey.isEmpty() || key != gateKey) return "{}"
            val list = try { org.json.JSONArray(args) } catch (_: Throwable) { org.json.JSONArray() }
            if (name in warpMethodNames) {
                // Ошибку WARP отдаём наружу текстом: «мост недоступен» без причины больше не появится.
                return try {
                    JSONObject().put("v", warpCall(name, list)).toString()
                } catch (t: Throwable) {
                    android.util.Log.e("LiryBridge", "warp bridge call failed: $name", t)
                    JSONObject().put("error", t.javaClass.simpleName + ": " + (t.message ?: "warp call failed")).toString()
                }
            }
            val method = methods[name] ?: return "{}"
            return try {
                val values = method.parameterTypes.mapIndexed { i, type ->
                    when (type) {
                        Boolean::class.javaPrimitiveType -> list.optBoolean(i)
                        Double::class.javaPrimitiveType -> list.optDouble(i, 1.0)
                        else -> if (list.isNull(i)) "" else list.optString(i)
                    }
                }
                val result = method.invoke(target, *values.toTypedArray())
                JSONObject().put("v", if (result is Unit) null else result).toString()
            } catch (t: Throwable) {
                android.util.Log.e("LiryBridge", "bridge call failed: $name", t)
                "{}"
            }
        }
    }

    /** В изолированном предпросмотре localStorage недоступен и бросает исключение: подменяем его памятью. */
    private fun withStorageShim(html: String): String {
        val shim = "<script>(function(){function m(){var d=Object.create(null);return{" +
            "getItem:function(k){return k in d?d[k]:null},setItem:function(k,v){d[k]=String(v)}," +
            "removeItem:function(k){delete d[k]},clear:function(){d=Object.create(null)}," +
            "key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}};" +
            "['localStorage','sessionStorage'].forEach(function(n){try{window[n].length}catch(e){" +
            "try{Object.defineProperty(window,n,{value:m(),configurable:true})}catch(_){}}})})()</script>"
        val anchor = Regex("(?i)<head(\\s[^>]*)?>").find(html) ?: Regex("(?i)<!doctype[^>]*>").find(html)
        val at = anchor?.range?.last?.plus(1) ?: 0
        return html.substring(0, at) + shim + html.substring(at)
    }

    inner class Bridge {
        @JavascriptInterface fun localModel(id: String) {
            // "hf:владелец/репозиторий:файл.gguf:sha256" (текст) или "sdhf:…" (картинки)
            val custom = Regex("^(hf|sdhf):([A-Za-z0-9][A-Za-z0-9._-]{0,95}/[A-Za-z0-9][A-Za-z0-9._-]{0,95}):([A-Za-z0-9][A-Za-z0-9._-]{0,119}\\.(?:gguf|safetensors)):([0-9a-f]{64})$").matchEntire(id)
            if (custom == null && id !in listOf("stop", "coder", "qwen", "sd")) return
            stopModel()
            if (id == "stop") return
            val kind = custom?.groupValues?.get(1) ?: id
            val extra = custom?.groupValues?.drop(2) ?: emptyList()
            val isImage = kind == "sd" || kind == "sdhf"
            val generation = modelGeneration.get()
            val userId = ensureUid()
            val context = this@MainActivity
            Thread({
                val key = java.util.UUID.randomUUID().toString()
                fun report(state: String, message: String = "", done: Long = -1, total: Long = 0) {
                    if (modelGeneration.get() != generation) return
                    val event = JSONObject().put("id", id).put("state", state).put("message", message)
                    if (done >= 0) event.put("done", done).put("total", total)
                    if (state == "ready") event.put("key", key)
                    emit("local_model", event)
                }
                try {
                    val script = context.assets.open("local-model.sh").bufferedReader().use { it.readText() }
                    val process = Runtime.prootCmd(context, userId, listOf("/bin/bash", "-c", script, "local-model", kind, key) + extra)
                    if (generation != modelGeneration.get()) { process.destroy(); return@Thread }
                    modelProcess = process
                    var announced = false
                    var last = ""
                    process.inputStream.bufferedReader().useLines { lines ->
                        lines.forEach { line ->
                            if (!announced) {
                                if (line == "IMAGE_READY" || line == "LLAMA_READY") {
                                    announced = true
                                    report(if (isImage) "image" else "ready")
                                } else if (line.startsWith("PROGRESS|")) {
                                    // PROGRESS|что качается|скачано байт|всего байт
                                    val p = line.split('|')
                                    if (p.size == 4) report("loading", p[1], p[2].toLongOrNull() ?: 0, p[3].toLongOrNull() ?: 0)
                                } else if (line.startsWith("STEP|")) {
                                    report("loading", line.substringAfter('|'))
                                } else if (line.isNotBlank()) {
                                    last = line.replace(key, "***").takeLast(160) // только для текста ошибки
                                }
                            }
                        }
                    }
                    val result = process.waitFor()
                    if (!announced || !isImage || result != 0) report("error", "Код $result · $last")
                } catch (e: Exception) {
                    report("error", e.message ?: "Не удалось запустить модель")
                }
            }, "local-model").start()
        }

        @JavascriptInterface fun state(): String = JSONObject().apply {
            put("version", BuildConfig.VERSION_NAME); put("code", BuildConfig.VERSION_CODE)
            put("user", Prefs.get(this@MainActivity, "email")); put("name", Prefs.get(this@MainActivity, "name"))
            put("guest", Prefs.get(this@MainActivity, "guest") == "1")
            if (Prefs.get(this@MainActivity, "guest") == "1") put("pw", Prefs.get(this@MainActivity, "guestpw"))
            put("googleConfigured", BuildConfig.GOOGLE_WEB_CLIENT_ID.isNotEmpty())
            put("installed", Runtime.isInstalled(this@MainActivity))
            put("core", Updater.installedCore(this@MainActivity))
            put("online", Runtime.isOnline(this@MainActivity))
            put("perms", perms()); put("flags", flags()); put("ready", ServerState.ready)
        }.toString()

        // --- account / lifecycle ---
        @JavascriptInterface fun signIn() { runOnUiThread { doSignIn() } }

        /** Гостевой профиль: у каждого гостя свой случайный ник и пароль (fresh=true — новый профиль). */
        @JavascriptInterface fun signInGuest(fresh: Boolean) {
            val gu = Prefs.get(this@MainActivity, "guestuid")
            when {
                fresh -> randomGuest()
                gu.isNotEmpty() -> { // return to the existing guest profile; its data is still on the phone
                    Prefs.put(this@MainActivity, "uid", gu)
                    Prefs.put(this@MainActivity, "email", Prefs.get(this@MainActivity, "guestemail"))
                    Prefs.put(this@MainActivity, "name", Prefs.get(this@MainActivity, "guestname"))
                    Prefs.put(this@MainActivity, "guest", "1")
                }
                else -> randomGuest()
            }
            emit("signin", JSONObject().put("ok", true).put("guest", true))
        }

        /** Вход по email без Google: uid = SHA-256(email), как и для Google-аккаунтов. У каждого email — свой изолированный профиль. */
        @JavascriptInterface fun signInEmail(email: String) {
            val e = email.trim().lowercase()
            if (!Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$").matches(e)) {
                emit("signin", JSONObject().put("ok", false).put("error", "Некорректный email")); return
            }
            val uid = MessageDigest.getInstance("SHA-256").digest(e.toByteArray())
                .joinToString("") { "%02x".format(it) }.take(24)
            Prefs.put(this@MainActivity, "uid", uid)
            Prefs.put(this@MainActivity, "email", e)
            Prefs.put(this@MainActivity, "name", e.substringBefore('@'))
            Prefs.put(this@MainActivity, "guest", ""); Prefs.put(this@MainActivity, "guestpw", "")
            emit("signin", JSONObject().put("ok", true))
        }

        @JavascriptInterface fun signOut() {
            runOnUiThread {
                Net.sseStop()
                stopService(Intent(this@MainActivity, OpenCodeService::class.java))
                // keep uid: chats/files stay on the phone, only the shown profile resets,
                // and the next "continue as guest" returns to the same data
                Prefs.put(this@MainActivity, "email", ""); Prefs.put(this@MainActivity, "name", "")
                lifecycleScope.launch {
                    try { CredentialManager.create(this@MainActivity).clearCredentialState(ClearCredentialStateRequest()) } catch (_: Exception) {}
                    emit("signedout", JSONObject())
                }
            }
        }

        @JavascriptInterface fun install() {
            thread {
                try {
                    Runtime.install(this@MainActivity) { emit("install", JSONObject().put("pct", it)) }
                    emit("install", JSONObject().put("done", true))
                } catch (e: Throwable) {
                    emit("install", JSONObject().put("error", e.message ?: e.toString()))
                }
            }
        }

        /** Nuclear retry: wipes every leftover of previous installs (old rootfs, partial extracts,
         *  renamed-aside dirs), then installs from scratch. Fixes any stale state on the phone. */
        @JavascriptInterface fun resetInstall() {
            thread {
                try {
                    stopService(Intent(this@MainActivity, OpenCodeService::class.java))
                    Runtime.rmrf(Runtime.rootfs(this@MainActivity))
                    Runtime.rmrf(File(filesDir, "rootfs.new"))
                    filesDir.listFiles()?.filter { f -> f.name.startsWith("rootfs.broken") }?.forEach { Runtime.rmrf(it) }
                    Runtime.install(this@MainActivity) { emit("install", JSONObject().put("pct", it)) }
                    emit("install", JSONObject().put("done", true))
                } catch (e: Throwable) {
                    emit("install", JSONObject().put("error", e.message ?: e.toString()))
                }
            }
        }

        @JavascriptInterface fun start() {
            runOnUiThread {
                val uid = ensureUid()
                ServerState.error = null; lastErr = null
                ContextCompat.startForegroundService(this@MainActivity, Intent(this@MainActivity, OpenCodeService::class.java).putExtra("uid", uid))
                if (ServerState.ready) emit("ready", JSONObject())
            }
        }

        @JavascriptInterface fun restartServer() {
            runOnUiThread {
                stopService(Intent(this@MainActivity, OpenCodeService::class.java))
                ServerState.ready = false
                if (lastReady) {
                    lastReady = false
                    emit("server", JSONObject().put("ready", false))
                }
                ui.postDelayed({ start() }, 700)
            }
        }

        @JavascriptInterface fun resetConfig() {
            runOnUiThread {
                val u = uid()
                if (u.isNotEmpty()) {
                    Runtime.sanitizeConfig(this@MainActivity, u, forceReset = true)
                }
                restartServer()
            }
        }

        @JavascriptInterface fun minimize() { runOnUiThread { moveTaskToBack(true) } }

        @JavascriptInterface fun grant(kind: String) {
            runOnUiThread {
                val pkg = Uri.parse("package:$packageName")
                when (kind) {
                    "notifications" -> if (Build.VERSION.SDK_INT >= 33) notifPerm.launch(Manifest.permission.POST_NOTIFICATIONS)
                    "microphone" -> microphonePerm.launch(Manifest.permission.RECORD_AUDIO)
                    "files" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) startActivity(Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, pkg))
                        else storagePerm.launch(arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE))
                    "install" -> startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, pkg))
                    "battery" -> startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg))
                }
            }
        }

        @JavascriptInterface fun setFlag(key: String, value: Boolean) {
            if (key in FLAG_KEYS) Prefs.putFlag(this@MainActivity, key, value)
        }

        // While the voice chat is open, Notifier drops event notifications and chimes entirely
        // (testSound included: JS also uses it as the quota chime, not only as a settings preview).
        @JavascriptInterface fun setVoiceChatActive(active: Boolean) { Notifier.setVoiceChatActive(this@MainActivity, active) }
        @JavascriptInterface fun testSound(kind: String) { Notifier.beep(kind) }
        @JavascriptInterface fun notify(kind: String, title: String, text: String) {
            runOnUiThread {
                try {
                    Notifier.event(this@MainActivity, kind, title, text)
                } catch (_: Exception) {}
            }
        }

        @JavascriptInterface fun startVoiceInput(lang: String) {
            runOnUiThread {
                pendingVoiceLang = lang
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    audioPerm.launch(Manifest.permission.RECORD_AUDIO)
                } else {
                    beginHeadlessVoice(lang)
                }
            }
        }

        @JavascriptInterface fun stopVoiceInput() {
            runOnUiThread {
                val rec = speechRec ?: return@runOnUiThread
                try { rec.stopListening() } catch (_: Exception) {}
                // stopListening should end in onResults/onError (which destroys the recognizer).
                // If neither arrives, do not leave the mic/focus held and the UI stuck forever.
                ui.postDelayed({
                    if (speechRec === rec) {
                        Log.w("OCM-VOICE", "no results after stopListening, destroying recognizer")
                        finishSpeechRec(rec)
                        emit("voice_error", JSONObject()
                            .put("code", SpeechRecognizer.ERROR_SPEECH_TIMEOUT)
                            .put("message", "Тишина"))
                    }
                }, 3000)
            }
        }

        @JavascriptInterface fun cancelVoiceInput() {
            runOnUiThread {
                destroySpeechRec()
            }
        }

        // Старые страницы могут запрашивать immersive; сохраняем API, но не скрываем панели.
        @JavascriptInterface fun insets(): String = lastInsets.toString()
        @JavascriptInterface fun setImmersive(on: Boolean) {
            runOnUiThread { showSystemBars() }
        }
        @JavascriptInterface fun setTheme(dark: Boolean) {
            Prefs.put(this@MainActivity, "darkTheme", if (dark) "1" else "0")
            runOnUiThread {
                val bg = if (dark) 0xFF0D0D10.toInt() else 0xFFF3F3F6.toInt()
                rootView.setBackgroundColor(bg)
                web.setBackgroundColor(bg)
                WindowCompat.getInsetsController(window, window.decorView)?.let {
                    it.isAppearanceLightStatusBars = !dark
                    it.isAppearanceLightNavigationBars = !dark
                }
            }
        }
        @JavascriptInterface fun immersiveOn(): Boolean = false
        @JavascriptInterface fun ttsSelect(id: String) = Tts.selectVoice(id)
        @JavascriptInterface fun ttsStatus(): String = Tts.status(this@MainActivity).toString()
        @JavascriptInterface fun ttsPrepare() { Tts.prepare(this@MainActivity) { n, d -> emit(n, d) } }
        @JavascriptInterface fun ttsSpeak(text: String, speed: Double): Int = Tts.speak(this@MainActivity, text, speed)
        @JavascriptInterface fun ttsStop() { Tts.stop() }
        @JavascriptInterface fun ttsDelete() { Tts.delete(this@MainActivity) }

        // --- network (local server) ---
        @JavascriptInterface fun http(id: String, method: String, path: String, body: String) {
            Net.request(this@MainActivity, id, method, path, body) { n, d -> emit(n, d) }
        }
        @JavascriptInterface fun extHttp(id: String, method: String, url: String, headersJson: String, body: String) {
            Net.extRequest(this@MainActivity, id, method, url, headersJson, body) { n, d -> emit(n, d) }
        }
        @JavascriptInterface fun drop(id: String) { Net.drop(this@MainActivity, id) }
        @JavascriptInterface fun sseStart() { Net.sseStart { n, d -> emit(n, d) } }
        @JavascriptInterface fun sseStop() { Net.sseStop() }
        @JavascriptInterface fun wsOpen(id: String, path: String) { Net.wsOpen(id, path) { n, d -> emit(n, d) } }
        @JavascriptInterface fun wsSend(id: String, text: String) { Net.wsSend(id, text) }
        @JavascriptInterface fun wsClose(id: String) { Net.wsClose(id) }

        // --- files (paths as the agent sees them) ---
        @JavascriptInterface fun ls(path: String): String = Runtime.ls(this@MainActivity, uid(), path).toString()
        @JavascriptInterface fun fs(op: String, path: String, arg: String): String = Runtime.fs(this@MainActivity, uid(), op, path, arg).toString()

        @JavascriptInterface fun readText(path: String): String = try {
            val f = Runtime.hostPath(this@MainActivity, uid(), path)
            if (!f.isFile) JSONObject().put("ok", false).put("err", "Not a file").toString()
            else if (f.length() > 2_000_000) JSONObject().put("ok", false).put("err", "File is too large").toString()
            else JSONObject().put("ok", true).put("text", f.readText()).toString()
        } catch (e: Exception) { JSONObject().put("ok", false).put("err", e.message ?: "failed").toString() }

        @JavascriptInterface fun writeText(path: String, text: String): String = try {
            val f = Runtime.hostPath(this@MainActivity, uid(), path)
            f.parentFile?.mkdirs(); f.writeText(text)
            JSONObject().put("ok", true).toString()
        } catch (e: Exception) { JSONObject().put("ok", false).put("err", e.message ?: "failed").toString() }

        @JavascriptInterface fun cfgRead(): String = try { cfgFile().takeIf { it.exists() }?.readText() ?: "" } catch (_: Exception) { "" }

        @JavascriptInterface fun cfgWrite(text: String): String = try {
            val f = cfgFile(); f.parentFile?.mkdirs(); f.writeText(text)
            JSONObject().put("ok", true).toString()
        } catch (e: Exception) { JSONObject().put("ok", false).put("err", e.message ?: "failed").toString() }

        @JavascriptInterface fun readLog(): String = try { File(filesDir, "server.log").readText().takeLast(60_000) } catch (_: Exception) { "" }

        @JavascriptInterface fun pickFile(kind: String, dir: String) {
            runOnUiThread { pendingKind = kind; pendingDir = dir; picker.launch(arrayOf("*/*")) }
        }

        @JavascriptInterface fun pickPath() {
            runOnUiThread { pathPicker.launch(arrayOf("*/*")) }
        }

        @JavascriptInterface fun pickImage() {
            runOnUiThread {
                try { imagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
                catch (_: Exception) { pathPicker.launch(arrayOf("image/*")) }
            }
        }

        // --- clipboard / share / links ---
        @JavascriptInterface fun copy(text: String) {
            runOnUiThread { (getSystemService(CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("OpenCode", text)) }
        }

        @JavascriptInterface fun pasteText(): String = try {
            (getSystemService(CLIPBOARD_SERVICE) as ClipboardManager).primaryClip?.getItemAt(0)?.coerceToText(this@MainActivity)?.toString() ?: ""
        } catch (_: Exception) { "" }

        @JavascriptInterface fun share(text: String) {
            runOnUiThread {
                val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text.take(400_000))
                startActivity(Intent.createChooser(send, null))
            }
        }

        @JavascriptInterface fun openLink(url: String) { runOnUiThread { openExternal(Uri.parse(url)) } }

        @JavascriptInterface fun openApp(target: String): Boolean = this@MainActivity.launchApp(target)

        @JavascriptInterface fun preparePreview(path: String): String = this@MainActivity.prepareWebPreview(path)

        @JavascriptInterface fun isOnline(): Boolean {
            return Runtime.isOnline(this@MainActivity)
        }

        // --- Media cache / save / share ---
        @JavascriptInterface fun cacheMediaImage(id: String, src: String, filename: String) {
            thread(name = "media-cache") {
                try {
                    val saved = cacheMediaBytes(src, filename)
                    val encodedPath = Uri.encode(saved.absolutePath)
                    emit("media_cached", JSONObject().apply {
                        put("id", id)
                        put("ok", true)
                        put("path", saved.absolutePath)
                        put("name", saved.name)
                        put("url", "https://appassets.androidplatform.net/_media/?path=$encodedPath")
                    })
                } catch (e: Exception) {
                    emit("media_cached", JSONObject().apply {
                        put("id", id)
                        put("ok", false)
                        put("error", e.message ?: "cache failed")
                    })
                }
            }
        }

        @JavascriptInterface fun saveMediaImage(src: String, filename: String) {
            thread(name = "media-save") {
                try {
                    val name = saveMediaToDownloads(src, filename)
                    emit("media_saved", JSONObject().put("ok", true).put("name", name))
                } catch (e: Exception) {
                    emit("media_saved", JSONObject().put("ok", false).put("error", e.message ?: "save failed"))
                }
            }
        }

        @JavascriptInterface fun shareImage(src: String, filename: String) {
            thread(name = "media-share") {
                try {
                    shareMediaFile(src, filename)
                } catch (e: Exception) {
                    runOnUiThread {
                        Toast.makeText(this@MainActivity, e.message ?: "Share failed", Toast.LENGTH_SHORT).show()
                    }
                }
            }
        }

        // --- OTA ---
        @JavascriptInterface fun checkUpdates() {
            thread {
                val o = JSONObject()
                try {
                    val a = Updater.latestApp()
                    if (a != null && a.code > BuildConfig.VERSION_CODE) o.put("app", JSONObject().put("name", a.name))
                } catch (e: Exception) { o.put("error", e.message ?: "offline") }
                try {
                    val t = Updater.latestCore()
                    if (t != null && t != Updater.installedCore(this@MainActivity)) o.put("core", t)
                } catch (e: Exception) { o.put("error", e.message ?: "offline") }
                emit("update", o)
            }
        }

        @JavascriptInterface fun applyAppUpdate() {
            thread {
                try {
                    if (!packageManager.canRequestPackageInstalls()) {
                        grant("install"); emit("update", JSONObject().put("error", "Allow installing apps, then try again")); return@thread
                    }
                    val a = Updater.latestApp() ?: throw IllegalStateException("No release found")
                    val f = Updater.downloadApp(this@MainActivity, a) { emit("update", JSONObject().put("pct", it).put("what", "app")) }
                    runOnUiThread { Updater.installApk(this@MainActivity, f) }
                } catch (e: Exception) { emit("update", JSONObject().put("error", e.message ?: "failed")) }
            }
        }

        @JavascriptInterface fun applyCoreUpdate() {
            thread {
                try {
                    val tag = Updater.latestCore() ?: throw IllegalStateException("No 1.x release found")
                    Updater.updateCore(this@MainActivity, tag) { emit("update", JSONObject().put("pct", it).put("what", "core")) }
                    emit("update", JSONObject().put("coreDone", tag))
                    restartServer()
                } catch (e: Exception) { emit("update", JSONObject().put("error", e.message ?: "failed")) }
            }
        }
    }

        @JavascriptInterface fun uiHandshake() { uiReady = true; ui.post { flushIntents(); flushShares() } }
        @JavascriptInterface fun hardRestart() {
            runOnUiThread {
                try { stopService(Intent(this@MainActivity, OpenCodeService::class.java)) } catch (_: Exception) {}
                ServerState.ready = false
                try {
                    val launch = packageManager.getLaunchIntentForPackage(packageName) ?: Intent(this@MainActivity, MainActivity::class.java)
                    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
                    val pi = PendingIntent.getActivity(
                        this@MainActivity, 42, launch,
                        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_CANCEL_CURRENT
                    )
                    val am = getSystemService(Context.ALARM_SERVICE) as android.app.AlarmManager
                    am.set(android.app.AlarmManager.RTC, System.currentTimeMillis() + 600, pi)
                } catch (_: Exception) {}
                ui.postDelayed({
                    try { java.lang.Runtime.getRuntime().exit(0) } catch (_: Exception) {}
                    try { android.os.Process.killProcess(android.os.Process.myPid()) } catch (_: Exception) {}
                }, 200)
            }
        }

        @JavascriptInterface fun ciState(): String {
            val o = JSONObject()
            for (p in listOf("github","gitlab","bitbucket","circleci","azure","codemagic","bitrise","googlecloud")) {
                val t = Prefs.get(this@MainActivity, "ci_$p")
                if (t.isNotEmpty()) o.put(p, JSONObject().put("connected", true).put("token", t))
            }
            return o.toString()
        }
        @JavascriptInterface fun ciSaveToken(id: String, provider: String, token: String) {
            runOnUiThread {
                Prefs.put(this@MainActivity, "ci_$provider", token.trim())
                emit("ci-save", JSONObject().put("id", id).put("ok", true))
            }
        }
        @JavascriptInterface fun ciClearToken(provider: String) {
            runOnUiThread { Prefs.put(this@MainActivity, "ci_$provider", "") }
        }
        @JavascriptInterface fun ciRequest(id: String, provider: String, method: String, path: String, body: String) {
            thread {
                val o = JSONObject().put("id", id)
                try {
                    val token = Prefs.get(this@MainActivity, "ci_$provider")
                    if (token.isEmpty()) throw IllegalStateException("Токен не подключён")
                    val base = when (provider) {
                        "github" -> "https://api.github.com"
                        "gitlab" -> "https://gitlab.com/api/v4"
                        "bitbucket" -> "https://api.bitbucket.org/2.0"
                        "circleci" -> "https://circleci.com/api/v2"
                        "codemagic" -> "https://api.codemagic.io"
                        "bitrise" -> "https://api.bitrise.io"
                        "googlecloud" -> "https://cloudbuild.googleapis.com"
                        "azure" -> "https://dev.azure.com"
                        else -> throw IllegalStateException("Неизвестный сервис")
                    }
                    val url = base + path
                    val client = okhttp3.OkHttpClient.Builder().connectTimeout(15, java.util.concurrent.TimeUnit.SECONDS).readTimeout(60, java.util.concurrent.TimeUnit.SECONDS).build()
                    val needsBody = method == "POST" || method == "PUT" || method == "PATCH"
                    val rb = if (needsBody) (if (body.isEmpty()) "{}" else body).toRequestBody("application/json".toMediaType()) else null
                    val req = okhttp3.Request.Builder().url(url).header("Authorization", "Bearer $token").method(method, rb).build()
                    client.newCall(req).execute().use { r ->
                        val bytes = r.body?.bytes() ?: ByteArray(0)
                        val txt = String(bytes, Charsets.UTF_8)
                        o.put("status", r.code)
                        try { o.put("body", org.json.JSONObject(txt)) } catch (_: Exception) { o.put("body", org.json.JSONObject().put("message", txt.take(400))) }
                    }
                } catch (e: Exception) { o.put("error", e.message ?: e.toString()) }
                emit("ci-resp", o)
            }
        }
        @JavascriptInterface fun silentSession(sid: String) {
            try { OpenCodeService.markSilentSession(sid) } catch (_: Exception) {}
        }

        /** Actionable notification tied to a session/question (approve, answer, stop from the shade). */
        @JavascriptInterface fun notifyAction(title: String, text: String, sessionId: String, questionId: String) {
            runOnUiThread {
                try {
                    Notifier.event(this@MainActivity, Notifier.ACTION, title, text,
                        sessionId = sessionId, questionId = questionId)
                } catch (_: Exception) {}
            }
        }

        /** Inline MM reply delivered by ActionReceiver through Prefs (one-shot). */
        @JavascriptInterface fun mmReplyQid(): String {
            val q = Prefs.get(this@MainActivity, "mm_reply_qid"); Prefs.put(this@MainActivity, "mm_reply_qid", ""); return q
        }
        @JavascriptInterface fun mmReplyText(): String {
            val t = Prefs.get(this@MainActivity, "mm_reply_text"); Prefs.put(this@MainActivity, "mm_reply_text", ""); return t
        }

        @JavascriptInterface fun netGet(url: String, headersJson: String, timeoutMs: Int): String = netGetImpl(url, headersJson, timeoutMs, null)
        private fun netGetImpl(url: String, headersJson: String, timeoutMs: Int, callId: String?): String = try {
            val hdrs = try { JSONObject(headersJson) } catch (_: Exception) { JSONObject() }
            val client = okhttp3.OkHttpClient.Builder()
                .connectTimeout(15, java.util.concurrent.TimeUnit.SECONDS)
                .readTimeout((timeoutMs.takeIf { it > 0 } ?: 20000).toLong(), java.util.concurrent.TimeUnit.MILLISECONDS)
                .followRedirects(true)
                .build()
            val rb = okhttp3.Request.Builder().url(url).get()
            hdrs.keys().forEach { k -> try { rb.header(k, hdrs.optString(k)) } catch (_: Exception) {} }
            val call = client.newCall(rb.build())
            if (callId != null) mediaCalls[callId] = call
            call.execute().use { r ->
                val body = r.body?.string() ?: ""
                JSONObject().put("ok", r.isSuccessful).put("status", r.code).put("body", body.take(2_000_000)).toString()
            }
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("status", 0).put("err", e.message ?: e.toString()).toString()
        }

        /**
         * POST to an external API and save the raw response body to a file.
         * Media APIs answer with binary data (PNG/MP3/MP4) or with JSON containing a URL, both of
         * which are awkward to move through the WebView; doing it natively avoids base64 bloat and
         * CORS entirely.
         */
        @JavascriptInterface fun netPostToFile(url: String, headersJson: String, body: String, destPath: String, timeoutMs: Int): String = netPostToFileImpl(url, headersJson, body, destPath, timeoutMs, null)
        private fun netPostToFileImpl(url: String, headersJson: String, body: String, destPath: String, timeoutMs: Int, callId: String?): String = try {
            val hdrs = try { JSONObject(headersJson) } catch (_: Exception) { JSONObject() }
            val dest = Runtime.hostPath(this@MainActivity, uid(), destPath)
            dest.parentFile?.mkdirs()
            val client = okhttp3.OkHttpClient.Builder()
                .connectTimeout(20, java.util.concurrent.TimeUnit.SECONDS)
                .readTimeout((timeoutMs.takeIf { it > 0 } ?: 180000).toLong(), java.util.concurrent.TimeUnit.MILLISECONDS)
                .writeTimeout(60, java.util.concurrent.TimeUnit.SECONDS)
                .followRedirects(true)
                .build()
            val mediaType = (hdrs.optString("Content-Type", "application/json")).toMediaType()
            hdrs.remove("Content-Type")
            val rb = okhttp3.Request.Builder().url(url).post(body.toRequestBody(mediaType))
            hdrs.keys().forEach { k -> try { rb.header(k, hdrs.optString(k)) } catch (_: Exception) {} }
            val call = client.newCall(rb.build())
            if (callId != null) mediaCalls[callId] = call
            call.execute().use { r ->
                val bytes = r.body?.bytes() ?: ByteArray(0)
                if (!r.isSuccessful) {
                    return JSONObject().put("ok", false).put("status", r.code)
                        .put("err", String(bytes, Charsets.UTF_8).take(1600)).toString()
                }
                val ct = r.header("Content-Type") ?: ""
                val trimmed = String(bytes, Charsets.UTF_8).trimStart()
                val looksJson = ct.startsWith("application/json") || ct.contains("+json") ||
                    trimmed.startsWith("{") || trimmed.startsWith("[")
                if (looksJson) {
                    // JSON may carry a multi-megabyte base64 image. Truncating it produced the
                    // misleading "response has no media" error and silently lost valid results.
                    return JSONObject().put("ok", true).put("json", true).put("status", r.code)
                        .put("body", String(bytes, Charsets.UTF_8)).toString()
                }
                dest.writeBytes(bytes)
                JSONObject().put("ok", true).put("status", r.code).put("path", destPath)
                    .put("size", bytes.size).put("mime", ct).toString()
            }
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("err", e.message ?: e.toString()).toString()
        }

        /** Downloads a URL to a file (CDNs return the real media after a JSON handshake). */
        @JavascriptInterface fun netDownloadToFile(url: String, headersJson: String, destPath: String, timeoutMs: Int): String = netDownloadToFileImpl(url, headersJson, destPath, timeoutMs, null)
        private fun netDownloadToFileImpl(url: String, headersJson: String, destPath: String, timeoutMs: Int, callId: String?): String = try {
            val hdrs = try { JSONObject(headersJson) } catch (_: Exception) { JSONObject() }
            val dest = Runtime.hostPath(this@MainActivity, uid(), destPath)
            dest.parentFile?.mkdirs()
            val client = okhttp3.OkHttpClient.Builder()
                .connectTimeout(20, java.util.concurrent.TimeUnit.SECONDS)
                .readTimeout((timeoutMs.takeIf { it > 0 } ?: 180000).toLong(), java.util.concurrent.TimeUnit.MILLISECONDS)
                .followRedirects(true)
                .build()
            val rb = okhttp3.Request.Builder().url(url).get()
            hdrs.keys().forEach { k -> try { rb.header(k, hdrs.optString(k)) } catch (_: Exception) {} }
            val call = client.newCall(rb.build())
            if (callId != null) mediaCalls[callId] = call
            call.execute().use { r ->
                if (!r.isSuccessful) {
                    val msg = try { r.body?.string()?.take(1600) ?: "" } catch (_: Exception) { "" }
                    return JSONObject().put("ok", false).put("status", r.code)
                        .put("err", if (msg.isEmpty()) "HTTP ${r.code}" else msg).toString()
                }
                r.body?.byteStream()?.use { inp -> dest.outputStream().use { out -> inp.copyTo(out, 1 shl 16) } }
                JSONObject().put("ok", true).put("path", destPath).put("size", dest.length())
                    .put("mime", r.header("Content-Type") ?: "").toString()
            }
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("err", e.message ?: e.toString()).toString()
        }

        /**
         * Async variants of the three media transfers above. A synchronous @JavascriptInterface
         * call runs on the WebView JS thread, so one 10-minute video generation blocked the whole
         * UI (no repaint, no taps) until the provider answered. These return immediately and report
         * through the "mediaNet" event; the UI awaits a promise keyed by id.
         */
        @JavascriptInterface fun netGetAsync(id: String, url: String, headersJson: String, timeoutMs: Int) {
            thread {
                val result = try { netGetImpl(url, headersJson, timeoutMs, id) }
                catch (e: Exception) { JSONObject().put("ok", false).put("err", e.message ?: e.toString()).toString() }
                finally { mediaCalls.remove(id) }
                emit("mediaNet", JSONObject().put("id", id).put("result", result))
            }
        }

        private val mediaCalls = java.util.concurrent.ConcurrentHashMap<String, okhttp3.Call>()

        @JavascriptInterface fun mediaNetCancel(id: String) {
            try { mediaCalls.remove(id)?.cancel() } catch (_: Exception) {}
        }

        @JavascriptInterface fun netPostToFileAsync(id: String, url: String, headersJson: String, body: String, destPath: String, timeoutMs: Int) {
            thread {
                val result = try { netPostToFileImpl(url, headersJson, body, destPath, timeoutMs, id) }
                catch (e: Exception) { JSONObject().put("ok", false).put("err", e.message ?: e.toString()).toString() }
                finally { mediaCalls.remove(id) }
                emit("mediaNet", JSONObject().put("id", id).put("result", result))
            }
        }

        @JavascriptInterface fun netDownloadToFileAsync(id: String, url: String, headersJson: String, destPath: String, timeoutMs: Int) {
            thread {
                val result = try { netDownloadToFileImpl(url, headersJson, destPath, timeoutMs, id) }
                catch (e: Exception) { JSONObject().put("ok", false).put("err", e.message ?: e.toString()).toString() }
                finally { mediaCalls.remove(id) }
                emit("mediaNet", JSONObject().put("id", id).put("result", result))
            }
        }

        /** Async variant: decoding multi-megabyte base64 on the JS thread froze the UI. */
        @JavascriptInterface fun writeDataUrlToFileAsync(id: String, dataUrl: String, destPath: String) {
            thread {
                val result = try { writeDataUrlToFile(dataUrl, destPath) }
                catch (e: Exception) { JSONObject().put("ok", false).put("err", e.message ?: e.toString()).toString() }
                emit("mediaNet", JSONObject().put("id", id).put("result", result))
            }
        }

        /** Writes a data: URL (base64) straight to a file — used when the model returns inline bytes. */
        @JavascriptInterface fun writeDataUrlToFile(dataUrl: String, destPath: String): String {
            return try {
                val comma = dataUrl.indexOf(',')
                if (comma < 0) {
                    JSONObject().put("ok", false).put("err", "not a data url").toString()
                } else {
                    val meta = dataUrl.substring(0, comma)
                    val payload = dataUrl.substring(comma + 1)
                    val bytes = if (meta.contains(";base64")) Base64.decode(payload, Base64.DEFAULT) else payload.toByteArray()
                    val dest = Runtime.hostPath(this@MainActivity, uid(), destPath)
                    dest.parentFile?.mkdirs()
                    dest.writeBytes(bytes)
                    JSONObject().put("ok", true).put("path", destPath).put("size", bytes.size).toString()
                }
            } catch (e: Exception) {
                JSONObject().put("ok", false).put("err", e.message ?: e.toString()).toString()
            }
        }

        @JavascriptInterface fun voiceSampleStart(destPath: String): String = try {
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                JSONObject().put("ok", false).put("err", "mic permission").toString()
            } else {
                runOnUiThread {
                    if (!webReady) return@runOnUiThread
                    try {
                        voiceRec?.release()
                        voiceRec = null
                        voiceRecPath = null
                        val dest = Runtime.hostPath(this@MainActivity, uid(), destPath)
                        dest.parentFile?.mkdirs()
                        @Suppress("DEPRECATION")
                        val r = android.media.MediaRecorder()
                        r.setAudioSource(android.media.MediaRecorder.AudioSource.MIC)
                        r.setOutputFormat(android.media.MediaRecorder.OutputFormat.MPEG_4)
                        r.setAudioEncoder(android.media.MediaRecorder.AudioEncoder.AAC)
                        r.setAudioSamplingRate(44100)
                        r.setAudioEncodingBitRate(128000)
                        r.setOutputFile(dest.absolutePath)
                        r.prepare(); r.start()
                        voiceRec = r; voiceRecPath = destPath
                        // hard stop at 60 s: a forgotten recorder must not run forever
                        ui.postDelayed({ if (voiceRec === r) voiceSampleStop() }, 60_000)
                    } catch (e: Exception) {
                        emit("voiceSample", JSONObject().put("ok", false).put("err", e.message ?: "record failed"))
                    }
                }
                JSONObject().put("ok", true).toString()
            }
        } catch (e: Exception) { JSONObject().put("ok", false).put("err", e.message ?: "failed").toString() }

        @JavascriptInterface fun voiceSampleStop(): String {
            val r = voiceRec ?: return JSONObject().put("ok", false).put("err", "not recording").toString()
            voiceRec = null
            return try {
                try { r.stop() } catch (_: Exception) {}
                r.release()
                val p = voiceRecPath ?: ""
                voiceRecPath = null
                val res = JSONObject().put("ok", true).put("path", p)
                emit("voiceSample", res)
                res.toString()
            } catch (e: Exception) { JSONObject().put("ok", false).put("err", e.message ?: "failed").toString() }
        }

        // ---- app lock: biometric (or device credential) gate ----
        @JavascriptInterface fun biometricAvailable(): Boolean = try {
            val bm = getSystemService(android.hardware.biometrics.BiometricManager::class.java)
            bm.canAuthenticate(android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_STRONG or
                android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL) ==
                android.hardware.biometrics.BiometricManager.BIOMETRIC_SUCCESS
        } catch (_: Exception) { false }

        @JavascriptInterface fun biometricUnlock(id: String, title: String) {
            runOnUiThread {
                try {
                    val exec = androidx.core.content.ContextCompat.getMainExecutor(this@MainActivity)
                    val prompt = android.hardware.biometrics.BiometricPrompt.Builder(this@MainActivity)
                        .setTitle(title.ifEmpty { "OpenCode Mobile" })
                        .setAllowedAuthenticators(android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_STRONG or
                            android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL)
                        .build()
                    prompt.authenticate(android.os.CancellationSignal(), exec,
                        object : android.hardware.biometrics.BiometricPrompt.AuthenticationCallback() {
                            override fun onAuthenticationSucceeded(result: android.hardware.biometrics.BiometricPrompt.AuthenticationResult) {
                                emit("appUnlock", JSONObject().put("id", id).put("ok", true))
                            }
                            override fun onAuthenticationFailed() {
                                emit("appUnlock", JSONObject().put("id", id).put("ok", false).put("retry", true))
                            }
                            override fun onAuthenticationError(code: Int, msg: CharSequence) {
                                emit("appUnlock", JSONObject().put("id", id).put("ok", false).put("err", msg.toString()))
                            }
                        })
                } catch (e: Exception) {
                    emit("appUnlock", JSONObject().put("id", id).put("ok", false).put("err", e.message ?: "failed"))
                }
            }
        }

        // ================= PHONE CONTROL (no ADB) =================
        @JavascriptInterface fun phoneStatus(): String = PhoneControl.status(this@MainActivity).toString()

        @JavascriptInterface fun phoneEnableAccessibility() {
            runOnUiThread { PhoneControl.openSettingsPage(this@MainActivity, "accessibility") }
        }

        @JavascriptInterface fun phoneGrantOverlay() {
            runOnUiThread {
                if (!Settings.canDrawOverlays(this@MainActivity))
                    overlayPerm.launch(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
            }
        }

        @JavascriptInterface fun phoneGrantDnd() {
            runOnUiThread { PhoneControl.openSettingsPage(this@MainActivity, "dnd") }
        }

        @JavascriptInterface fun phoneGrantWriteSettings() {
            runOnUiThread { PhoneControl.openSettingsPage(this@MainActivity, "write_settings") }
        }

        /** Executes one phone command synchronously where possible; gestures run on a worker. */
        @JavascriptInterface fun phoneCommand(cmd: String, argsJson: String): String {
            val args = try { org.json.JSONArray(argsJson) } catch (_: Exception) { org.json.JSONArray() }
            fun a(i: Int) = args.optString(i, "")
            return try {
                when (cmd.lowercase()) {
                    "status" -> PhoneControl.status(this@MainActivity).toString()
                    "open", "app" -> PhoneControl.openAppDetailed(this@MainActivity, a(0)).toString()
                    "apps" -> JSONObject().put("ok", true).put("apps", PhoneControl.listApps(this@MainActivity)).toString()
                    "torch", "flashlight" -> JSONObject().put("ok", PhoneControl.flashlight(this@MainActivity, a(0) != "off")).toString()
                    "dnd" -> PhoneControl.dnd(this@MainActivity, a(0)).toString()
                    "volume" -> PhoneControl.volume(this@MainActivity, a(0), a(1).toIntOrNull()).toString()
                    "brightness" -> PhoneControl.brightness(this@MainActivity, a(0).toIntOrNull()).toString()
                    "settings" -> JSONObject().put("ok", PhoneControl.openSettingsPage(this@MainActivity, a(0))).toString()
                    "back", "home", "recents", "notifications", "quicksettings", "power", "lock", "split" -> {
                        val svc = PhoneAccessibilityService.instance
                        if (svc == null) JSONObject().put("ok", false).put("err", "accessibility_off").toString()
                        else JSONObject().put("ok", svc.global(cmd)).toString()
                    }
                    "screenshot_system" -> {
                        val svc = PhoneAccessibilityService.instance
                        if (svc == null) JSONObject().put("ok", false).put("err", "accessibility_off").toString()
                        else JSONObject().put("ok", svc.global("screenshot")).toString()
                    }
                    "macro" -> JSONObject().put("ok", false).put("err", "macros removed").toString()
                    else -> JSONObject().put("ok", false).put("err", "unknown cmd").toString()
                }
            } catch (e: Exception) { JSONObject().put("ok", false).put("err", e.message ?: "failed").toString() }
        }

        /** Async gesture/screenshot/text commands (they block on gesture completion). */
        @JavascriptInterface fun phoneCommandAsync(id: String, cmd: String, argsJson: String) {
            thread {
                val args = try { org.json.JSONArray(argsJson) } catch (_: Exception) { org.json.JSONArray() }
                fun a(i: Int) = args.optString(i, "")
                val svc = PhoneAccessibilityService.instance
                val name = cmd.lowercase()
                // The real screen is shared with the user: wait until they stop touching it.
                val gated = name in GATED_COMMANDS
                val blocked = if (gated) PhoneTurn.await(this@MainActivity) else null
                val result = try {
                    when {
                        blocked != null -> blocked.toString()
                        svc == null && name !in NO_ACCESSIBILITY -> JSONObject().put("ok", false).put("err", "accessibility_off").toString()
                        else -> when (name) {
                            "tap" -> JSONObject().put("ok", svc!!.tap(a(0).toFloat(), a(1).toFloat())).toString()
                            "longpress" -> JSONObject().put("ok", svc!!.longPress(a(0).toFloat(), a(1).toFloat(), a(2).toLongOrNull() ?: 650)).toString()
                            "swipe" -> JSONObject().put("ok", svc!!.swipe(a(0).toFloat(), a(1).toFloat(), a(2).toFloat(), a(3).toFloat(), a(4).toLongOrNull() ?: 300)).toString()
                            "text", "taptext", "find" -> svc!!.tapTextSmart(a(0), a(1) == "exact", a(2).toIntOrNull() ?: 0, true).toString()
                            "scroll" -> JSONObject().put("ok", svc!!.scroll(if (a(0) == "up" || a(0) == "-1") -1 else 1)).toString()
                            "waittext" -> svc!!.waitText(a(0), a(1).toLongOrNull() ?: 8000).toString()
                            "type" -> svc!!.typeAnywhere(a(0), a(1) == "append").toString()
                            "screen" -> svc!!.screenText().put("ok", true).toString()
                            "recorder" -> if (a(0) == "stop") svc!!.recorderStop().toString() else svc!!.recorderStart().toString()
                            "journal" -> JSONObject().put("ok", true).put("journal", svc!!.journal()).toString()
                            "replay" -> svc!!.replay(args).toString()
                            "open", "app" -> { svc?.markAgent(4000); PhoneControl.openAppDetailed(this@MainActivity, a(0)).toString() }
                            "waitidle" -> {
                                val w = PhoneTurn.await(this@MainActivity, (a(0).toLongOrNull() ?: 60L) * 1000L)
                                (w ?: JSONObject().put("ok", true).put("idle", true)).toString()
                            }
                            "done" -> PhoneTurn.finish(this@MainActivity, a(0) != "keep").toString()
                            "shot", "screenshot" -> {
                                val dest = a(0).ifEmpty { "/sdcard/Download/OCM/screens/shot_" + System.currentTimeMillis() + ".png" }
                                val host = Runtime.hostPath(this@MainActivity, uid(), dest)
                                svc!!.screenshot(host.absolutePath)
                            }
                            else -> phoneCommand(cmd, argsJson)
                        }
                    }
                } catch (e: Exception) { JSONObject().put("ok", false).put("err", e.message ?: "failed").toString() }
                if (gated && blocked == null) PhoneTurn.touch()
                emit("phoneResult", JSONObject().put("id", id).put("result", result))
            }
        }

        @JavascriptInterface fun phoneTurnSet(on: Boolean, idleSec: Int) {
            Prefs.putFlag(this@MainActivity, "phone_turn_mode", on)
            Prefs.put(this@MainActivity, "phone_idle_sec", idleSec.coerceIn(3, 300).toString())
        }

        // ================= AGENT SECOND SCREEN (own virtual display) =================

        @JavascriptInterface fun screenStatus(): String = try {
            AgentScreen.status(this@MainActivity).toString()
        } catch (e: Exception) { JSONObject().put("ok", false).put("err", e.message ?: "status failed").toString() }

        @JavascriptInterface fun screenShizukuRequest() { runOnUiThread { ShizukuBridge.requestPermission() } }

        @JavascriptInterface fun screenShizukuOpen() { runOnUiThread { ShizukuBridge.openApp(this@MainActivity) } }

        @JavascriptInterface fun screenPreview(on: Boolean) {
            thread {
                val r = try { AgentDisplay.preview(this@MainActivity, on) } catch (e: Exception) { JSONObject().put("ok", false).put("err", e.message ?: "preview failed") }
                emit("screenPreview", r)
            }
        }

        @JavascriptInterface fun phoneServerStart() { runOnUiThread { PhoneServer.start(this@MainActivity) { n, d -> emit(n, d) } } }
        @JavascriptInterface fun phoneServerStop() { PhoneServer.stop() }
        @JavascriptInterface fun phoneAnswer(id: String, payload: String) {
            try { PhoneServer.answer(id, JSONObject(payload)) } catch (_: Exception) {}
        }
        @JavascriptInterface fun notifyMedia(title: String, text: String) {
            runOnUiThread {
                try {
                    Notifier.media(this@MainActivity, title, text)
                } catch (_: Exception) {}
            }
        }

        // --- network (local server) ---
        @JavascriptInterface fun warpStatus(): String {
            // The user can enable WARP from the settings screen after the app started
            // in direct mode. Initialise the manager for every status request so the
            // first mode change also installs the change listener and gate.
            ensureWarp()
            return WarpManager.statusJson()
        }

        @JavascriptInterface fun warpRefreshGeo() {
            ensureWarp()
            thread(name = "warp-geo") { WarpManager.refreshGeo(this@MainActivity) }
        }

        @JavascriptInterface fun warpSetConfig(json: String) {
            ensureWarp()
            WarpManager.applyConfigJson(this@MainActivity, json)
        }

        @JavascriptInterface fun warpRotate(sessionId: String) {
            ensureWarp()
            thread(name = "warp-rotate") {
                val res = WarpManager.rotateNow(this@MainActivity)
                res.put("sessionID", sessionId)
                emit("warp_rotated", res)
            }
        }

        @JavascriptInterface fun warpClearBurned(): String {
            ensureWarp()
            return WarpManager.clearBurned(this@MainActivity)
        }

        @JavascriptInterface fun warpImportWg(name: String, confText: String): String {
            ensureWarp()
            return WarpManager.importWgConfig(this@MainActivity, name, confText)
        }

        @JavascriptInterface fun warpSelectWg(id: String): String {
            ensureWarp()
            return WarpManager.selectWgConfig(this@MainActivity, id)
        }

        @JavascriptInterface fun warpDeleteWg(id: String): String {
            ensureWarp()
            return WarpManager.deleteWgConfig(this@MainActivity, id)
        }

        // --- T2I media cache / save / share ---
        @JavascriptInterface fun readDataUrl(id: String, path: String) {
            thread {
                val result = try {
                    val f = Runtime.hostPath(this@MainActivity, uid(), path)
                    when {
                        !f.isFile -> JSONObject().put("ok", false).put("err", "Not a file").toString()
                        f.length() > 8L * 1024 * 1024 -> JSONObject().put("ok", false).put("err", "File is too large (max 8 MB)").toString()
                        else -> {
                            val mime = when (f.extension.lowercase()) {
                                "png" -> "image/png"; "jpg", "jpeg" -> "image/jpeg"; "webp" -> "image/webp"; "gif" -> "image/gif"
                                "mp4" -> "video/mp4"; "webm" -> "video/webm"; "mov" -> "video/quicktime"
                                "mp3" -> "audio/mpeg"; "wav" -> "audio/wav"; "m4a" -> "audio/mp4"; "ogg", "opus" -> "audio/ogg"; "flac" -> "audio/flac"
                                "pdf" -> "application/pdf"
                                else -> "application/octet-stream"
                            }
                            JSONObject().put("ok", true).put("mime", mime)
                                .put("data", Base64.encodeToString(f.readBytes(), Base64.NO_WRAP)).toString()
                        }
                    }
                } catch (e: Exception) { JSONObject().put("ok", false).put("err", e.message ?: e.toString()).toString() }
                emit("mediaNet", JSONObject().put("id", id).put("result", result))
            }
        }

        // OCR (014): extract text from a screenshot attachment. Async: ML Kit may download the
        // model on first use; the UI gets an 'ocr' event with the result.
        @JavascriptInterface fun ocrImage(id: String, dataUrl: String) {
            thread {
                val result = try {
                    val comma = dataUrl.indexOf(',')
                    if (comma < 0) JSONObject().put("ok", false).put("err", "bad data url").toString()
                    else {
                        val bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT)
                        val bmp = android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                            ?: throw IllegalArgumentException("cannot decode image")
                        val img = com.google.mlkit.vision.text.TextRecognition
                            .getClient(com.google.mlkit.vision.text.latin.TextRecognizerOptions.DEFAULT_OPTIONS)
                        val task = img.process(com.google.mlkit.vision.common.InputImage.fromBitmap(bmp, 0))
                        val text = com.google.android.gms.tasks.Tasks.await(task, 60, java.util.concurrent.TimeUnit.SECONDS)
                        JSONObject().put("ok", true).put("text", text.text).toString()
                    }
                } catch (e: Exception) { JSONObject().put("ok", false).put("err", e.message ?: e.toString()).toString() }
                emit("ocr", JSONObject().put("id", id).put("result", result))
            }
        }

        // Resource stats are computed on a background thread; the JS thread never blocks on the directory walk.
        @JavascriptInterface fun resourceStats(): String {
            val now = System.currentTimeMillis()
            val cached = resStatsCache
            if (cached.isNotEmpty() && now - resStatsAt < 2000) return cached
            if (!resStatsBusy) {
                resStatsBusy = true
                thread {
                    try { resStatsCache = computeResourceStats(); resStatsAt = System.currentTimeMillis() } catch (_: Exception) {}
                    resStatsBusy = false
                }
            }
            return if (cached.isNotEmpty()) cached else computeResourceStats()
        }

        private fun computeResourceStats(): String = try {
            val o = JSONObject()
            val am = getSystemService(Context.ACTIVITY_SERVICE) as android.app.ActivityManager
            val mi = android.app.ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
            o.put("ramTotal", mi.totalMem); o.put("ramAvail", mi.availMem); o.put("ramLow", mi.lowMemory)
            val rt = java.lang.Runtime.getRuntime()
            o.put("jvmUsed", rt.totalMemory() - rt.freeMemory()); o.put("jvmMax", rt.maxMemory())
            val pid = android.os.Process.myPid()
            val mem = am.getProcessMemoryInfo(intArrayOf(pid))
            if (mem.isNotEmpty()) o.put("appPssKb", mem[0].totalPss)
            // CPU load: two /proc/stat samples 120 ms apart (cheap, no busy loop)
            fun cpu(): LongArray {
                val l = File("/proc/stat").readLines().first().split(Regex("\\s+")).drop(1).mapNotNull { it.toLongOrNull() }
                val idle = (l.getOrElse(3) { 0L }) + (l.getOrElse(4) { 0L })
                return longArrayOf(l.sum(), idle)
            }
            try {
                val a = cpu(); Thread.sleep(120); val b = cpu()
                val dt = (b[0] - a[0]).coerceAtLeast(1)
                o.put("cpuPct", ((dt - (b[1] - a[1])) * 100 / dt).toInt().coerceIn(0, 100))
            } catch (_: Exception) {}
            fun dirSize(f: File): Long {
                var n = 0L
                try { f.walkTopDown().maxDepth(6).forEach { if (it.isFile) n += it.length() } } catch (_: Exception) {}
                return n
            }
            o.put("rootfsBytes", dirSize(Runtime.rootfs(this@MainActivity)))
            o.put("profileBytes", dirSize(File(filesDir, "users")))
            val stat = android.os.StatFs(filesDir.path)
            o.put("diskFree", stat.availableBytes); o.put("diskTotal", stat.totalBytes)
            o.put("serverReady", ServerState.ready)
            o.toString()
        } catch (e: Exception) { JSONObject().put("err", e.message ?: "failed").toString() }

        /** End-to-end self check of the local pipeline: UI → Kotlin → 127.0.0.1 → server. */
        @JavascriptInterface fun securePut(key: String, value: String): Boolean = SecureStore.put(this@MainActivity, key, value)
        @JavascriptInterface fun secureGet(key: String): String = SecureStore.get(this@MainActivity, key)
        @JavascriptInterface fun secureRemove(key: String): Boolean = SecureStore.remove(this@MainActivity, key)
        @JavascriptInterface fun secureImportLegacy(json: String): Boolean = SecureStore.importLegacy(this@MainActivity, json)
        @JavascriptInterface fun diagnose(): String = try {
            val o = JSONObject()
            o.put("ready", ServerState.ready)
            o.put("port", ServerState.port)
            o.put("pwLen", ServerState.password.length)
            o.put("error", ServerState.error ?: "")
            o.put("installed", Runtime.isInstalled(this@MainActivity))
            o.put("uidLen", Prefs.get(this@MainActivity, "uid").length)
            o.put("webReady", webReady)
            // 1) can we open a TCP connection to the loopback port?
            var tcp = false
            try {
                java.net.Socket().use { s ->
                    s.connect(java.net.InetSocketAddress("127.0.0.1", ServerState.port), 1500)
                    tcp = true
                }
            } catch (_: Exception) {}
            o.put("tcp", tcp)
            // 2) does the server answer /global/health with the stored password?
            var code = -1; var body = ""
            if (tcp) try {
                val con = java.net.URL("http://127.0.0.1:${ServerState.port}/global/health").openConnection() as java.net.HttpURLConnection
                con.connectTimeout = 2500; con.readTimeout = 3000
                con.setRequestProperty("Authorization", Runtime.basic(ServerState.password))
                code = con.responseCode
                body = try { con.inputStream.bufferedReader().use { it.readText() }.take(300) } catch (_: Exception) { "" }
                con.disconnect()
            } catch (e: Exception) { o.put("healthErr", e.message ?: "") }
            o.put("healthCode", code)
            o.put("healthBody", body)
            // 3) proxy shim (used for third-party OpenAI-compatible providers)
            o.put("shimPort", ProxyShim.currentPort(this@MainActivity))
            o.put("shimRunning", ProxyShim.isRunning())
            // 4) tail of the server log, the single most useful thing when startup fails
            o.put("logTail", try { File(filesDir, "server.log").readLines().takeLast(25).joinToString("\n") } catch (_: Exception) { "" })
            o.toString()
        } catch (e: Exception) {
            JSONObject().put("error", e.message ?: "failed").toString()
        }
        @JavascriptInterface fun shimUrl(): String = ProxyShim.baseUrl(this@MainActivity)
        @JavascriptInterface fun gitRun(dir: String, args: String): String = try {
            val u = uid()
            if (!Runtime.isInstalled(this@MainActivity)) JSONObject().put("ok", false).put("err", "runtime not installed").toString()
            else {
                val parts = Regex("\"([^\"]*)\"|'([^']*)'|(\\S+)").findAll(args).map {
                    it.groupValues[1].ifEmpty { it.groupValues[2].ifEmpty { it.groupValues[3] } }
                }.filter { it.isNotEmpty() }.toList()
                // git must never wait for credentials or a pager inside the sandbox: that used to
                // block the WebView thread forever. /bin/sh is always present in the rootfs (unlike
                // /usr/bin/env), and single quotes keep every argument literal.
                val q = { a: String -> "'" + a.replace("'", "'\\''") + "'" }
                val script = "export GIT_TERMINAL_PROMPT=0 GIT_ASKPASS=/bin/true GIT_EDITOR=true GIT_PAGER=cat LC_ALL=C; " +
                    "exec /usr/bin/git -C " + q(dir.ifEmpty { "/root" }) + parts.joinToString("") { " " + q(it) } + " </dev/null"
                val p = Runtime.prootCmd(this@MainActivity, u, listOf("/bin/sh", "-c", script))
                val out = StringBuilder()
                val limit = 512 * 1024
                val reader = Thread {
                    try {
                        java.io.BufferedReader(java.io.InputStreamReader(p.inputStream, Charsets.UTF_8)).use { r ->
                            var line = r.readLine()
                            while (line != null) {
                                if (out.length < limit) out.append(line).append('\n')
                                line = r.readLine()
                            }
                        }
                    } catch (_: Exception) {}
                }
                reader.isDaemon = true
                reader.start()
                // `pull`/`push` on a slow network can take minutes; kill after 120s so the UI unblocks.
                val finished = p.waitFor(120, java.util.concurrent.TimeUnit.SECONDS)
                if (!finished) {
                    try { p.destroyForcibly() } catch (_: Exception) {}
                    JSONObject().put("ok", false).put("err", "git timed out").put("out", out.toString()).toString()
                } else {
                    val code = try { p.exitValue() } catch (_: Exception) { -1 }
                    JSONObject().put("ok", code == 0).put("code", code).put("out", out.toString()).toString()
                }
            }
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("err", e.message ?: "failed").toString()
        }

        /**
         * Snapshot of the working tree into a shadow git repo, so any prompt can be rolled back.
         * Uses `git stash create` semantics but keeps the objects: a commit is created in a
         * separate GIT_DIR so the user's own repository index/history is never touched.
         */
        @JavascriptInterface fun checkpointCreate(dir: String, label: String): String = try {
            // IMPORTANT: this used to run git synchronously inside a @JavascriptInterface call, which
            // blocks the WebView JS thread — every prompt paid several seconds (sometimes tens of
            // seconds) of "waiting for the model". It runs on a background thread now and reports
            // the result through the "checkpoint" event.
            val u = uid()
            if (!Runtime.isInstalled(this@MainActivity)) JSONObject().put("ok", false).put("err", "runtime not installed").toString()
            else {
                thread {
                    try {
                        val id = System.currentTimeMillis().toString()
                        val q = { a: String -> "'" + a.replace("'", "'\\''") + "'" }
                        // One shadow repo PER PROJECT: a shared repo let a snapshot of project A
                        // be restored into project B, and `git clean` then deleted B's files.
                        val repo = checkpointRepo(dir.ifEmpty { "/root" })
                        val script = buildString {
                            append("export GIT_DIR=").append(q(repo)).append(" GIT_WORK_TREE=").append(q(dir.ifEmpty { "/root" }))
                            append(" GIT_TERMINAL_PROMPT=0 GIT_PAGER=cat LC_ALL=C; ")
                            append("mkdir -p ").append(q(repo + "/info")).append("; ")
                            append("printf 'node_modules/\n.git/\ndist/\nbuild/\n.cache/\ntmp/\n*.log\n' > ").append(q(repo + "/info/exclude")).append("; ")
                            append("git rev-parse --git-dir >/dev/null 2>&1 || git init -q; ")
                            append("git add -A >/dev/null 2>&1; ")
                            // --porcelain is empty when nothing changed: skip the commit entirely
                            append("if [ -z \"$(git status --porcelain)\" ]; then echo NONE; exit 0; fi; ")
                            append("git -c user.name=OCM -c user.email=bot@ocm.local commit -q -m ").append(q(label.ifEmpty { "checkpoint" })).append(" --allow-empty 2>&1; ")
                            append("git rev-parse HEAD")
                        }
                        val p = Runtime.prootCmd(this@MainActivity, u, listOf("/bin/sh", "-c", script))
                        val out = p.inputStream.bufferedReader().use { it.readText() }.trim()
                        val done = p.waitFor(90, java.util.concurrent.TimeUnit.SECONDS)
                        if (!done) try { p.destroyForcibly() } catch (_: Exception) {}
                        val sha = out.lines().lastOrNull { it.length in 7..64 && it.all { c -> c.isLetterOrDigit() } } ?: ""
                        if (sha.isEmpty()) {
                            emit("checkpoint", JSONObject().put("ok", true).put("skipped", out.contains("NONE")).put("id", id))
                        } else {
                            try {
                                java.io.File(Runtime.home(this@MainActivity, u), ".ocm/checkpoints/index.tsv").appendText(
                                    id + "\t" + sha + "\t" + dir + "\t" + label.replace('\t', ' ').replace('\n', ' ') + "\t" + repo + "\n"
                                )
                            } catch (_: Exception) {}
                            emit("checkpoint", JSONObject().put("ok", true).put("id", id).put("sha", sha))
                        }
                    } catch (e: Exception) {
                        emit("checkpoint", JSONObject().put("ok", false).put("err", e.message ?: "failed"))
                    }
                }
                JSONObject().put("ok", true).put("queued", true).toString()
            }
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("err", e.message ?: "failed").toString()
        }

        @JavascriptInterface fun checkpointList(): String = try {
            val u = uid()
            val meta = java.io.File(Runtime.home(this@MainActivity, u), ".ocm/checkpoints/index.tsv")
            val arr = org.json.JSONArray()
            if (meta.isFile) {
                meta.readLines().filter { it.isNotBlank() }.takeLast(200).reversed().forEach { line ->
                    val p = line.split('\t')
                    if (p.size >= 3) arr.put(JSONObject().put("id", p[0]).put("sha", p[1]).put("dir", p[2]).put("label", if (p.size > 3) p[3] else "").put("legacy", p.size < 5))
                }
            }
            JSONObject().put("ok", true).put("items", arr).toString()
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("err", e.message ?: "failed").toString()
        }

        /** Restores the working tree of `dir` to a checkpoint (tracked files only). */
        @JavascriptInterface fun checkpointRestore(dir: String, sha: String): String = try {
            val u = uid()
            if (!Runtime.isInstalled(this@MainActivity)) JSONObject().put("ok", false).put("err", "runtime not installed").toString()
            else {
                val q = { a: String -> "'" + a.replace("'", "'\\''") + "'" }
                val repo = checkpointRepo(dir.ifEmpty { "/root" })
                val script = buildString {
                    append("export GIT_DIR=").append(q(repo)).append(" GIT_WORK_TREE=").append(q(dir.ifEmpty { "/root" }))
                    append(" GIT_TERMINAL_PROMPT=0 GIT_PAGER=cat LC_ALL=C; ")
                    append("git checkout -f ").append(q(sha)).append(" -- . 2>&1; ")
                    append("git clean -fdq 2>&1; ")
                    append("echo RESTORED")
                }
                // Restore may take minutes on a big tree: run off the JS thread like create does.
                thread {
                    try {
                        val p = Runtime.prootCmd(this@MainActivity, u, listOf("/bin/sh", "-c", script))
                        val out = p.inputStream.bufferedReader().use { it.readText() }
                        val done = p.waitFor(180, java.util.concurrent.TimeUnit.SECONDS)
                        if (!done) try { p.destroyForcibly() } catch (_: Exception) {}
                        emit("checkpointRestore", JSONObject().put("ok", done && out.contains("RESTORED")).put("dir", dir).put("out", out.takeLast(4000)))
                    } catch (e: Exception) {
                        emit("checkpointRestore", JSONObject().put("ok", false).put("dir", dir).put("err", e.message ?: "failed"))
                    }
                }
                JSONObject().put("ok", true).put("queued", true).toString()
            }
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("err", e.message ?: "failed").toString()
        }

        @JavascriptInterface fun autoBackupState(): String = try {
            JSONObject().put("enabled", Prefs.flag(this@MainActivity, "auto_backup", false))
                .put("intervalHours", Prefs.get(this@MainActivity, "auto_backup_hours", "24"))
                .put("hasPassword", Prefs.get(this@MainActivity, "auto_backup_pw").isNotEmpty())
                .toString()
        } catch (e: Exception) { JSONObject().put("enabled", false).toString() }

        @JavascriptInterface fun autoBackupConfigure(enabled: Boolean, hours: Int, password: String): String = try {
            if (password.isNotEmpty()) Prefs.put(this@MainActivity, "auto_backup_pw", password)
            Prefs.putFlag(this@MainActivity, "auto_backup", enabled)
            Prefs.put(this@MainActivity, "auto_backup_hours", hours.coerceIn(6, 168).toString())
            val ctx = this@MainActivity
            val req = androidx.work.PeriodicWorkRequestBuilder<BackupWorker>(
                hours.coerceIn(6, 168).toLong(), java.util.concurrent.TimeUnit.HOURS
            ).build()
            val wm = androidx.work.WorkManager.getInstance(ctx)
            if (enabled) {
                wm.enqueueUniquePeriodicWork(
                    BackupWorker.UNIQUE,
                    androidx.work.ExistingPeriodicWorkPolicy.UPDATE,
                    req
                )
            } else {
                wm.cancelUniqueWork(BackupWorker.UNIQUE)
            }
            JSONObject().put("ok", true).toString()
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("err", e.message ?: "failed").toString()
        }

        @JavascriptInterface fun autoBackupNow(password: String): String = try {
            val home = Runtime.home(this@MainActivity, uid())
            val out = Backup.runAutoBackup(this@MainActivity, uid(), password.ifEmpty { Prefs.get(this@MainActivity, "auto_backup_pw") })
            JSONObject().put("ok", true).put("path", out.absolutePath).put("size", out.length()).toString()
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("err", e.message ?: "failed").toString()
        }

        @JavascriptInterface fun backupProfile(password: String): String = backupProfileFull(password, "")

        /** (89) Full export: profile files + WebView settings dump + media manifest, all encrypted. */
        @JavascriptInterface fun backupProfileFull(password: String, settingsJson: String): String = try {
            val home = Runtime.home(this@MainActivity, uid())
            val dir = Backup.backupDir(this@MainActivity)
            val out = File(dir, "OCM-backup-" + System.currentTimeMillis() + ".ocmbak")
            val extras = HashMap<String, ByteArray>()
            if (settingsJson.isNotEmpty()) extras["settings.json"] = settingsJson.toByteArray(Charsets.UTF_8)
            try {
                val mediaDir = File("/storage/emulated/0/Download/OCM/media")
                if (mediaDir.isDirectory) {
                    val manifest = org.json.JSONArray()
                    mediaDir.walkTopDown().maxDepth(3).forEach { f ->
                        if (f.isFile) manifest.put(JSONObject().put("path", f.absolutePath).put("size", f.length()).put("at", f.lastModified()))
                    }
                    extras["media-manifest.json"] = manifest.toString().toByteArray(Charsets.UTF_8)
                }
            } catch (_: Exception) {}
            val skipped = Backup.backupZip(home, out, password, extras)
            JSONObject().put("ok", true).put("path", out.absolutePath).put("size", out.length()).put("skipped", skipped).put("full", true).toString()
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("err", e.message ?: "failed").toString()
        }

        @JavascriptInterface fun restoreProfile(password: String, path: String): String = try {
            val home = Runtime.home(this@MainActivity, uid())
            val src = File(path.ifEmpty { File(cacheDir, "restore.ocmbak").absolutePath })
            if (!src.exists()) JSONObject().put("ok", false).put("err", "backup file not found").toString()
            else {
                val extras = Backup.restoreZip(src, home, password)
                val o = JSONObject().put("ok", true).put("path", src.absolutePath)
                // (89) hand the settings dump back to the UI so it can re-apply localStorage
                extras["settings.json"]?.let { o.put("settings", String(it, Charsets.UTF_8)) }
                o.toString()
            }
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("err", e.message ?: "failed").toString()
        }

        /** Light haptic tick for confirmations (send, toggle, long-press). */
        @JavascriptInterface fun haptic(kind: String) {
            try {
                val v = if (Build.VERSION.SDK_INT >= 31) getSystemService(android.os.VibratorManager::class.java)?.defaultVibrator
                    else @Suppress("DEPRECATION") getSystemService(android.os.Vibrator::class.java)
                val ms = when (kind) { "heavy" -> 24L; "light" -> 8L; else -> 12L }
                if (Build.VERSION.SDK_INT >= 29) v?.vibrate(android.os.VibrationEffect.createPredefined(
                    if (kind == "heavy") android.os.VibrationEffect.EFFECT_HEAVY_CLICK else android.os.VibrationEffect.EFFECT_TICK))
                else @Suppress("DEPRECATION") v?.vibrate(ms)
            } catch (_: Exception) {}
        }

        // --- clipboard / share / links ---

    // ---------- Media helpers for image rendering/cache/save/share ----------

    private fun imageMimeFromExt(ext: String): String? = when (ext.lowercase()) {
        "png" -> "image/png"
        "jpg", "jpeg" -> "image/jpeg"
        "webp" -> "image/webp"
        "gif" -> "image/gif"
        "bmp" -> "image/bmp"
        "avif" -> "image/avif"
        "svg" -> "image/svg+xml"
        else -> null
    }

    private fun extFromMime(mime: String): String = when {
        mime.contains("png") -> "png"
        mime.contains("webp") -> "webp"
        mime.contains("gif") -> "gif"
        mime.contains("svg") -> "svg"
        mime.contains("jpeg") || mime.contains("jpg") -> "jpg"
        else -> "png"
    }

    private fun resolveMediaFile(rawPath: String): File? {
        val clean = rawPath.trim().removePrefix("file://")
        if (clean.isEmpty()) return null
        val candidate = if (clean.startsWith(filesDir.absolutePath) || clean.startsWith(cacheDir.absolutePath)) {
            File(clean)
        } else {
            Runtime.hostPath(this, uid(), clean)
        }
        val canon = try { candidate.canonicalFile } catch (_: Exception) { return null }
        val allowedRoots = listOf(filesDir, cacheDir, Environment.getExternalStorageDirectory()).mapNotNull {
            try { it.canonicalPath } catch (_: Exception) { null }
        }
        if (allowedRoots.none { canon.path == it || canon.path.startsWith(it + File.separator) }) return null
        if (!canon.isFile || canon.length() <= 0L || canon.length() > 30_000_000L) return null
        return canon
    }

    private fun serveMediaFile(rawPath: String): WebResourceResponse? {
        val f = resolveMediaFile(rawPath) ?: return null
        val mime = imageMimeFromExt(f.extension) ?: return null
        val headers = mapOf(
            "Access-Control-Allow-Origin" to "*",
            "Cache-Control" to "public, max-age=86400"
        )
        return WebResourceResponse(mime, null, 200, "OK", headers, f.inputStream())
    }

    private fun resolveImagePayload(src: String): Pair<ByteArray, String> {
        val trimmed = src.trim()
        if (trimmed.startsWith("data:image/", ignoreCase = true)) {
            val comma = trimmed.indexOf(',')
            require(comma > 0) { "Invalid data URL" }
            val meta = trimmed.substring(5, comma)
            val mime = meta.substringBefore(';').ifBlank { "image/png" }
            val b64 = trimmed.substring(comma + 1).replace("\\s+".toRegex(), "")
            return Base64.decode(b64, Base64.DEFAULT) to mime
        }
        if (trimmed.startsWith("https://appassets.androidplatform.net/_media/", ignoreCase = true)) {
            val path = Uri.parse(trimmed).getQueryParameter("path") ?: ""
            val f = resolveMediaFile(path) ?: error("Media file not found")
            val mime = imageMimeFromExt(f.extension) ?: "image/png"
            return f.readBytes() to mime
        }
        if (trimmed.startsWith("http://", ignoreCase = true) || trimmed.startsWith("https://", ignoreCase = true)) {
            val req = okhttp3.Request.Builder().url(trimmed).build()
            Net.externalClient().newCall(req).execute().use { r ->
                require(r.isSuccessful) { "HTTP ${r.code}" }
                val bytes = r.body?.bytes() ?: error("Empty image body")
                val ct = r.header("Content-Type")?.substringBefore(';')?.trim()?.lowercase() ?: "image/png"
                val mime = if (ct.startsWith("image/")) ct else "image/png"
                return bytes to mime
            }
        }
        val f = resolveMediaFile(trimmed) ?: error("Image file not accessible")
        val mime = imageMimeFromExt(f.extension) ?: "image/png"
        return f.readBytes() to mime
    }

    private fun cleanImageName(rawName: String, mime: String): String {
        val base = rawName.replace(Regex("[^A-Za-z0-9._-]"), "_").ifBlank { "ocm_${System.currentTimeMillis()}" }
        val ext = extFromMime(mime)
        return if (Regex("\\.(png|jpg|jpeg|webp|gif|bmp|svg)$", RegexOption.IGNORE_CASE).containsMatchIn(base)) base else "$base.$ext"
    }

    private fun cacheMediaBytes(src: String, rawName: String): File {
        val (bytes, mime) = resolveImagePayload(src)
        val dir = File(filesDir, "media").apply { mkdirs() }
        val name = cleanImageName(rawName.ifBlank { "image_${System.currentTimeMillis()}" }, mime)
        val out = File(dir, name)
        out.writeBytes(bytes)
        return out
    }

    private fun saveMediaToDownloads(src: String, rawName: String): String {
        val (bytes, mime) = resolveImagePayload(src)
        val name = cleanImageName(rawName.ifBlank { "opencode_${System.currentTimeMillis()}" }, mime)
        val cv = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, name)
            put(MediaStore.MediaColumns.MIME_TYPE, mime)
            put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/OpenCode")
        }
        val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv)
            ?: error("Unable to create Downloads entry")
        contentResolver.openOutputStream(uri)?.use { it.write(bytes) } ?: error("Failed writing image")
        return name
    }

    private fun shareMediaFile(src: String, rawName: String) {
        val (bytes, mime) = resolveImagePayload(src)
        val name = cleanImageName(rawName.ifBlank { "opencode_share" }, mime)
        val dir = File(cacheDir, "share").apply { mkdirs() }
        val file = File(dir, name)
        file.writeBytes(bytes)
        val uri = FileProvider.getUriForFile(this, "${packageName}.files", file)
        runOnUiThread {
            val send = Intent(Intent.ACTION_SEND)
                .setType(mime)
                .putExtra(Intent.EXTRA_STREAM, uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            startActivity(Intent.createChooser(send, null))
        }
    }

    companion object {
        val FLAG_KEYS = listOf("snd_done", "snd_action", "snd_quota", "snd_media", "noseccomp", "overlay_only_busy")

        /** Agent commands that change the shared screen: they wait until the user is idle. */
        private val GATED_COMMANDS = setOf(
            "tap", "longpress", "swipe", "text", "taptext", "find", "scroll", "type", "open", "app",
            "back", "home", "recents", "notifications", "quicksettings", "power", "lock", "split",
            "screenshot_system", "replay"
        )

        /** Agent commands that work without the accessibility service. */
        private val NO_ACCESSIBILITY = setOf("shot", "screenshot", "open", "app", "waitidle", "done")
    }
}

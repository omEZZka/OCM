package app.opencode_by_omma

import android.content.Context
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.Image
import android.media.ImageReader
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.os.Process
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject
import java.io.FileOutputStream
import kotlin.math.min

/**
 * The agent's own screen: a virtual display that nothing else on the phone shows.
 *
 * Frames are read from an ImageReader (agent screenshots) and, when asked for, mirrored into a
 * small floating window so the user can watch the agent work without being able to disturb it.
 */
object AgentDisplay {
    const val WIDTH = 720
    const val HEIGHT = 1600
    const val DPI = 240

    @Volatile private var reader: ImageReader? = null
    @Volatile private var display: VirtualDisplay? = null
    private var thread: HandlerThread? = null
    @Volatile private var running = false
    private val lock = Object()
    @Volatile private var latest: Bitmap? = null
    @Volatile private var seq = 0L
    @Volatile private var wantFrame = false
    @Volatile private var previewOn = false
    @Volatile private var preview: AgentPreview? = null

    fun active(): Boolean = display != null

    fun displayId(): Int = try { display?.display?.displayId ?: -1 } catch (_: Exception) { -1 }

    fun previewShown(): Boolean = previewOn

    @Synchronized
    fun ensure(c: Context): JSONObject {
        display?.let { return JSONObject().put("ok", true).put("displayId", displayId()).put("reused", true) }
        return try {
            val app = c.applicationContext
            val r = ImageReader.newInstance(WIDTH, HEIGHT, PixelFormat.RGBA_8888, 3)
            val t = HandlerThread("agent-screen", Process.THREAD_PRIORITY_BACKGROUND)
            t.start()
            val h = Handler(t.looper)
            val d = app.getSystemService(DisplayManager::class.java).createVirtualDisplay(
                "OCM Agent Screen", WIDTH, HEIGHT, DPI, r.surface,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_PUBLIC or
                    DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION or
                    DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY
            )
            reader = r; thread = t; display = d; running = true
            r.setOnImageAvailableListener({ onFrame() }, h)
            JSONObject().put("ok", true).put("displayId", displayId()).put("width", WIDTH).put("height", HEIGHT).put("dpi", DPI)
        } catch (e: Exception) {
            release()
            JSONObject().put("ok", false).put("err", e.message ?: "virtual display failed")
        }
    }

    @Synchronized
    fun release() {
        running = false
        wantFrame = false
        previewOn = false
        try { reader?.setOnImageAvailableListener(null, null) } catch (_: Exception) {}
        try { display?.release() } catch (_: Exception) {}
        try { reader?.close() } catch (_: Exception) {}
        try { thread?.quitSafely() } catch (_: Exception) {}
        display = null; reader = null; thread = null
        synchronized(lock) { latest = null }
        preview?.hide()
        preview = null
    }

    // Frames arrive on the reader's own thread; images must be closed or the producer stalls.
    private fun onFrame() {
        if (!running) return
        val r = reader ?: return
        val img = try { r.acquireLatestImage() } catch (_: Exception) { null } ?: return
        try {
            if (!wantFrame && !previewOn) return
            val bmp = toBitmap(img) ?: return
            synchronized(lock) { latest = bmp; seq++ }
            if (previewOn) preview?.post(bmp)
        } catch (_: Exception) {
        } finally {
            try { img.close() } catch (_: Exception) {}
        }
    }

    private fun toBitmap(image: Image): Bitmap? {
        val plane = image.planes.firstOrNull() ?: return null
        val buf = plane.buffer
        val ps = plane.pixelStride
        val rs = plane.rowStride
        val w = image.width
        val h = image.height
        if (ps < 4 || w <= 0 || h <= 0) return null
        val row = ByteArray(rs)
        val pixels = IntArray(w * h)
        buf.rewind()
        for (y in 0 until h) {
            val avail = buf.remaining()
            if (avail < ps) break
            val n = min(rs, avail)
            buf.get(row, 0, n)
            val base = y * w
            for (x in 0 until w) {
                val o = x * ps
                if (o + 3 >= n) break
                pixels[base + x] = ((row[o + 3].toInt() and 0xFF) shl 24) or
                    ((row[o].toInt() and 0xFF) shl 16) or
                    ((row[o + 1].toInt() and 0xFF) shl 8) or
                    (row[o + 2].toInt() and 0xFF)
            }
        }
        return Bitmap.createBitmap(pixels, w, h, Bitmap.Config.ARGB_8888)
    }

    /** Latest frame; waits for a new one, then accepts the unchanged frame instead of stalling. */
    fun capture(timeoutMs: Long = 4000): Bitmap? {
        val start = synchronized(lock) { seq }
        wantFrame = true
        val end = System.currentTimeMillis() + timeoutMs
        val quick = System.currentTimeMillis() + 350
        while (System.currentTimeMillis() < end) {
            val now = System.currentTimeMillis()
            val bmp = synchronized(lock) { if (seq != start || now >= quick) latest else null }
            if (bmp != null) { wantFrame = false; return bmp }
            Thread.sleep(40)
        }
        wantFrame = false
        return synchronized(lock) { latest }
    }

    fun save(c: Context, uid: String, guestPath: String, jpeg: Boolean): JSONObject {
        val bmp = capture() ?: return JSONObject().put("ok", false).put("err", "no frame yet")
        return try {
            val f = Runtime.hostPath(c, uid, guestPath)
            f.parentFile?.mkdirs()
            FileOutputStream(f).use { bmp.compress(if (jpeg) Bitmap.CompressFormat.JPEG else Bitmap.CompressFormat.PNG, 90, it) }
            JSONObject().put("ok", true).put("path", guestPath).put("size", f.length()).put("width", bmp.width).put("height", bmp.height)
        } catch (e: Exception) { JSONObject().put("ok", false).put("err", e.message ?: "save failed") }
    }

    /** Floating mirror of the agent screen for the user (needs the overlay permission). */
    fun preview(c: Context, on: Boolean): JSONObject {
        val app = c.applicationContext
        if (!on) {
            previewOn = false
            preview?.hide()
            return JSONObject().put("ok", true).put("preview", false)
        }
        if (!Settings.canDrawOverlays(app)) return JSONObject().put("ok", false).put("err", "overlay permission is not granted")
        val d = ensure(app)
        if (!d.optBoolean("ok")) return d
        val p = preview ?: AgentPreview(app).also { preview = it }
        p.show()
        previewOn = true
        return JSONObject().put("ok", true).put("preview", true).put("displayId", displayId())
    }
}

/** Draggable 200dp-wide window that shows the agent screen; never focusable, never in the way. */
private class AgentPreview(private val context: Context) {
    private val ui = Handler(Looper.getMainLooper())
    private var wm: WindowManager? = null
    private var root: LinearLayout? = null
    private var image: ImageView? = null
    private var params: WindowManager.LayoutParams? = null
    @Volatile private var lastPost = 0L

    fun show() = ui.post {
        if (root == null) build()
        val r = root ?: return@post
        val p = params ?: return@post
        try { wm?.addView(r, p) } catch (_: Exception) {}
    }

    fun hide() = ui.post {
        try { root?.let { wm?.removeView(it) } } catch (_: Exception) {}
    }

    fun post(bmp: Bitmap) {
        val now = System.currentTimeMillis()
        if (now - lastPost < 500) return
        lastPost = now
        val img = image ?: return
        ui.post { try { img.setImageBitmap(bmp) } catch (_: Exception) {} }
    }

    private fun build() {
        val w = context.getSystemService(WindowManager::class.java) ?: return
        val density = context.resources.displayMetrics.density
        val viewW = (200 * density).toInt()
        val viewH = viewW * AgentDisplay.HEIGHT / AgentDisplay.WIDTH
        val img = ImageView(context).apply {
            layoutParams = LinearLayout.LayoutParams(viewW, viewH)
            scaleType = ImageView.ScaleType.FIT_CENTER
            setBackgroundColor(0xFF000000.toInt())
        }
        val head = TextView(context).apply {
            text = "Экран агента"
            setTextColor(0xFFFFFFFF.toInt())
            textSize = 11f
            setPadding((8 * density).toInt(), (4 * density).toInt(), (8 * density).toInt(), (4 * density).toInt())
            setBackgroundColor(0xE6121214.toInt())
        }
        val box = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL; addView(head); addView(img) }
        val p = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE, PixelFormat.TRANSLUCENT
        ).apply { gravity = Gravity.TOP or Gravity.END; x = (8 * density).toInt(); y = (64 * density).toInt() }
        var sx = 0; var sy = 0; var px = 0; var py = 0
        head.setOnTouchListener { _, e ->
            when (e.action) {
                MotionEvent.ACTION_DOWN -> { sx = e.rawX.toInt(); sy = e.rawY.toInt(); px = p.x; py = p.y; true }
                MotionEvent.ACTION_MOVE -> {
                    p.x = px - (e.rawX.toInt() - sx)
                    p.y = py + (e.rawY.toInt() - sy)
                    try { w.updateViewLayout(box, p) } catch (_: Exception) {}
                    true
                }
                else -> false
            }
        }
        wm = w; root = box; image = img; params = p
    }
}

package app.opencode_by_omma

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import app.opencode_by_omma.widget.CoreStatusWidget

/** Publishes live task state to the home-screen status widget. */
object WidgetUpdater {
    // Status events arrive many times per second while an agent works; rebuilding RemoteViews and
    // broadcasting an update for each one is pure overhead. Coalesce to 2 updates per second and
    // always flush the last state, so the widget never stays stale.
    private const val MIN_GAP_MS = 500L
    private val main = Handler(Looper.getMainLooper())
    private val gate = Any()
    @Volatile private var lastRefresh = 0L
    @Volatile private var pending: Runnable? = null

    fun set(context: Context, title: String, subtitle: String, running: Boolean, progress: Int = -1) {
        Prefs.put(context, "widget_title", title)
        Prefs.put(context, "widget_sub", subtitle)
        Prefs.putFlag(context, "widget_running", running)
        Prefs.put(context, "widget_progress", progress.toString())
        refresh(context)
    }

    fun idle(context: Context) {
        val port = ServerState.port
        set(context, "Ядро активно", if (port > 0) "Linux ARM64 • :$port" else "Ожидание запуска", false)
    }

    fun refresh(context: Context) {
        // Guard the throttle state: refresh() is called from the SSE watcher thread and from UI
        // code; @Volatile alone let two threads post duplicate runnables (one un-cancellable).
        synchronized(gate) {
            val now = android.os.SystemClock.elapsedRealtime()
            val since = now - lastRefresh
            if (since < MIN_GAP_MS) {
                if (pending == null) {
                    val app = context.applicationContext
                    val r = Runnable { synchronized(gate) { pending = null; lastRefresh = 0L }; refresh(app) }
                    pending = r
                    main.postDelayed(r, MIN_GAP_MS - since)
                }
                return
            }
            pending?.let { main.removeCallbacks(it) }
            pending = null
            lastRefresh = now
        }
        try {
            val mgr = AppWidgetManager.getInstance(context)
            val ids = mgr.getAppWidgetIds(ComponentName(context, CoreStatusWidget::class.java))
            if (ids.isNotEmpty()) {
                val i = Intent(context, CoreStatusWidget::class.java).apply {
                    action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
                    putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
                }
                context.sendBroadcast(i)
            }
        } catch (_: Exception) {}
    }
}

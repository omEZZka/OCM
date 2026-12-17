package app.opencode_by_omma

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity

/**
 * The agent's own app window: a WebView that exists only on the agent's virtual display.
 *
 * It carries no OC bridge and no file access, so a page can render and run its own scripts but
 * cannot reach the profile, the keys or the phone. Only [AgentScreen] drives it.
 */
class AgentWebActivity : ComponentActivity() {
    companion object {
        @Volatile var instance: AgentWebActivity? = null
        @Volatile var pendingUrl: String = "about:blank"
        @Volatile var loadedUrl: String = ""
        @Volatile var title: String = ""
        @Volatile var progress: Int = 0
        @Volatile var ready: Boolean = false
    }

    private var web: WebView? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        instance = this
        val w = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
            setBackgroundColor(Color.WHITE)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.setSupportMultipleWindows(false)
            settings.javaScriptCanOpenWindowsAutomatically = false
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.setGeolocationEnabled(false)
            settings.setSupportZoom(false)
            settings.useWideViewPort = false
            settings.loadWithOverviewMode = false
            webViewClient = object : WebViewClient() {
                // stay inside the agent's screen: only web pages, never an intent into the user's apps
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val u = request.url?.toString() ?: return true
                    return !(u.startsWith("http://") || u.startsWith("https://") || u.startsWith("about:"))
                }
                override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
                    AgentWebActivity.loadedUrl = url; AgentWebActivity.ready = false
                }
                override fun onPageFinished(view: WebView, url: String) {
                    AgentWebActivity.loadedUrl = url; AgentWebActivity.title = view.title ?: ""; AgentWebActivity.ready = true
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onProgressChanged(view: WebView, newProgress: Int) { AgentWebActivity.progress = newProgress }
                override fun onReceivedTitle(view: WebView, t: String) { AgentWebActivity.title = t }
            }
        }
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(w, true)
        web = w
        setContentView(w)
        w.loadUrl(intent?.getStringExtra("url") ?: pendingUrl)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val u = intent.getStringExtra("url") ?: return
        AgentWebActivity.ready = false
        web?.loadUrl(u)
    }

    fun view(): WebView? = web

    override fun onDestroy() {
        if (instance === this) instance = null
        AgentWebActivity.ready = false
        try { web?.destroy() } catch (_: Exception) {}
        web = null
        super.onDestroy()
    }
}

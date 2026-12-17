package app.opencode_by_omma

import android.app.ActivityOptions
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Parcel
import android.os.SystemClock
import android.view.MotionEvent
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import rikka.shizuku.Shizuku
import rikka.shizuku.ShizukuBinderWrapper
import java.net.URLEncoder
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * The agent's second screen, independent of what the user does on the phone.
 *
 * Two modes share one virtual display:
 *  - "own": the agent's own WebView with its own cookies and storage (web apps, any site);
 *  - "app": an installed app launched onto that display through Shizuku (shell rights).
 *
 * The user never sees it unless the floating preview is switched on, and nothing the user does on
 * the real screen reaches it.
 */
object AgentScreen {
    private val WEB_APPS = mapOf(
        "telegram" to "https://web.telegram.org/k/",
        "youtube" to "https://m.youtube.com",
        "vk" to "https://m.vk.com",
        "whatsapp" to "https://web.whatsapp.com",
        "gmail" to "https://mail.google.com/mail/mu/mp/999/",
        "mail" to "https://mail.google.com/mail/mu/mp/999/",
        "calendar" to "https://calendar.google.com",
        "github" to "https://github.com",
        "x" to "https://x.com",
        "twitter" to "https://x.com",
        "reddit" to "https://www.reddit.com",
        "instagram" to "https://www.instagram.com",
        "discord" to "https://discord.com/app",
        "notion" to "https://www.notion.so",
        "wikipedia" to "https://ru.m.wikipedia.org",
        "yandex" to "https://ya.ru",
        "google" to "https://www.google.com",
        "bing" to "https://www.bing.com",
        "maps" to "https://maps.google.com",
        "translate" to "https://translate.google.com",
        "ozon" to "https://m.ozon.ru",
        "avito" to "https://m.avito.ru",
        "wildberries" to "https://m.wildberries.ru"
    )

    private val READ_JS = """
        (function(){const out=[];const seen=Object.create(null);
        for(const el of document.querySelectorAll('a,button,input,textarea,select,[role=button],[role=link],[role=tab],[contenteditable=true]')){
        const r=el.getBoundingClientRect();if(r.width<4||r.height<4)continue;
        const t=(el.innerText||el.value||el.getAttribute('aria-label')||el.getAttribute('placeholder')||el.title||'').trim().slice(0,120);
        if(!t)continue;const k=t+'@'+Math.round(r.x)+','+Math.round(r.y);if(seen[k])continue;seen[k]=1;
        out.push({text:t,tag:el.tagName.toLowerCase(),x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2),w:Math.round(r.width),h:Math.round(r.height)});}
        return JSON.stringify({title:document.title,url:location.href,text:(document.body?document.body.innerText:'').slice(0,6000),items:out.slice(0,200)});})()
    """.trimIndent()

    private val TYPE_JS = """
        (function(t){const el=document.activeElement;if(!el||el===document.body)return 'no focused field';
        if(el.isContentEditable){document.execCommand('insertText',false,t);return 'ok';}
        const proto=el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
        const d=Object.getOwnPropertyDescriptor(proto,'value');if(!d||!d.set)return 'not editable';
        d.set.call(el,(el.value||'')+t);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return 'ok';})(TEXT)
    """.trimIndent()

    private val SCROLL_JS = """
        (function(dy){let best=document.scrollingElement||document.documentElement;let max=best.scrollHeight-best.clientHeight;
        for(const el of document.querySelectorAll('*')){const o=getComputedStyle(el).overflowY;if(o!=='auto'&&o!=='scroll')continue;
        const m=el.scrollHeight-el.clientHeight;if(m>max){max=m;best=el;}}
        best.scrollBy(0,dy);return Math.round(best.scrollTop);})(DY)
    """.trimIndent()

    @Volatile private var mode = ""
    @Volatile private var appPackage = ""

    fun status(c: Context): JSONObject = JSONObject()
        .put("ok", true)
        .put("active", AgentDisplay.active())
        .put("displayId", AgentDisplay.displayId())
        .put("width", AgentDisplay.WIDTH)
        .put("height", AgentDisplay.HEIGHT)
        .put("mode", mode)
        .put("package", appPackage)
        .put("url", AgentWebActivity.loadedUrl)
        .put("title", AgentWebActivity.title)
        .put("preview", AgentDisplay.previewShown())
        .put("shizuku", ShizukuBridge.state(c))

    fun handle(c: Context, cmd: String, args: JSONArray, uid: String): JSONObject {
        fun a(i: Int) = args.optString(i, "")
        return try {
            when (cmd.lowercase()) {
                "status" -> status(c)
                "open" -> open(c, a(0))
                "tap" -> tap(a(0).toFloatOrNull() ?: 0f, a(1).toFloatOrNull() ?: 0f)
                "longpress" -> tap(a(0).toFloatOrNull() ?: 0f, a(1).toFloatOrNull() ?: 0f, a(2).toLongOrNull() ?: 700L)
                "swipe" -> swipe(a(0).toFloatOrNull() ?: 0f, a(1).toFloatOrNull() ?: 0f, a(2).toFloatOrNull() ?: 0f, a(3).toFloatOrNull() ?: 0f, a(4).toLongOrNull() ?: 300L)
                "scroll" -> scroll(a(0))
                "click" -> click(a(0))
                "type" -> type(a(0))
                "read", "screen" -> read()
                "eval" -> eval(a(0))
                "back" -> back()
                "forward" -> forward()
                "reload" -> reload()
                "home" -> home()
                "shot", "screenshot" -> shot(c, uid, a(0))
                "preview" -> AgentDisplay.preview(c, a(0) != "off")
                "close" -> close()
                else -> JSONObject().put("ok", false).put("err", "unknown cmd: $cmd")
            }
        } catch (e: Exception) { JSONObject().put("ok", false).put("err", e.message ?: "failed") }
    }

    // ---------- opening ----------

    fun open(c: Context, target: String): JSONObject {
        val t = target.trim()
        if (t.isEmpty()) return JSONObject().put("ok", false).put("err", "empty target")
        val forced = t.startsWith("app:") || t.startsWith("pkg:")
        val name = if (forced) t.substringAfter(':').trim() else t
        if (name.isEmpty()) return JSONObject().put("ok", false).put("err", "empty target")
        if (forced || (!name.startsWith("http") && !WEB_APPS.containsKey(name.lowercase()) && installed(c, name))) {
            return openApp(c, name)
        }
        val url = when {
            name.startsWith("http://") || name.startsWith("https://") -> name
            WEB_APPS.containsKey(name.lowercase()) -> WEB_APPS[name.lowercase()]!!
            else -> "https://www.bing.com/search?q=" + URLEncoder.encode(name, "UTF-8")
        }
        return openOwn(c, url)
    }

    private fun installed(c: Context, pkg: String): Boolean =
        try { c.packageManager.getLaunchIntentForPackage(pkg) != null } catch (_: Exception) { false }

    private fun openOwn(c: Context, url: String): JSONObject {
        val d = AgentDisplay.ensure(c)
        if (!d.optBoolean("ok")) return d
        val act = AgentWebActivity.instance
        if (act != null) {
            act.runOnUiThread { try { act.view()?.loadUrl(url) } catch (_: Exception) {} }
        } else {
            AgentWebActivity.pendingUrl = url
            val i = Intent(c, AgentWebActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_MULTIPLE_TASK)
                .putExtra("url", url)
            c.startActivity(i, ActivityOptions.makeBasic().setLaunchDisplayId(AgentDisplay.displayId()).toBundle())
        }
        mode = "own"
        appPackage = ""
        return JSONObject().put("ok", true).put("mode", "own").put("url", url)
            .put("displayId", AgentDisplay.displayId()).put("size", "${AgentDisplay.WIDTH}x${AgentDisplay.HEIGHT}")
    }

    private fun openApp(c: Context, name: String): JSONObject {
        val li = try { c.packageManager.getLaunchIntentForPackage(name) } catch (_: Exception) { null }
            ?: return JSONObject().put("ok", false).put("err", "app not installed: $name")
        val comp = li.component ?: return JSONObject().put("ok", false).put("err", "no launch activity: $name")
        val d = AgentDisplay.ensure(c)
        if (!d.optBoolean("ok")) return d
        if (!ShizukuBridge.connect(c)) {
            return JSONObject().put("ok", false).put("err", "shizuku: " + ShizukuBridge.state(c))
                .put("hint", "Installed apps on the agent screen need Shizuku running with permission. Web apps (`screen open <url>`) work without it.")
        }
        // the agent's own page must not stay on top of the app
        val act = AgentWebActivity.instance
        if (act != null) {
            act.runOnUiThread { try { act.finish() } catch (_: Exception) {} }
            Thread.sleep(400)
        }
        val id = AgentDisplay.displayId().toString()
        val r = ShizukuBridge.exec(arrayOf("am", "start", "--display", id, "-f", "0x10000000", "-n", "${comp.packageName}/${comp.className}"))
        if (!r.optBoolean("ok")) return r.put("hint", "am start failed on display $id")
        mode = "app"
        appPackage = comp.packageName
        return JSONObject().put("ok", true).put("mode", "app").put("package", comp.packageName)
            .put("displayId", AgentDisplay.displayId()).put("size", "${AgentDisplay.WIDTH}x${AgentDisplay.HEIGHT}")
    }

    // ---------- input ----------

    private fun noScreen() = JSONObject().put("ok", false).put("err", "the agent screen is closed; use `screen open <url|app>`")
    private fun noPage() = JSONObject().put("ok", false).put("err", "no agent page; use `screen open <url>`")
    private fun ownOnly(what: String) = JSONObject().put("ok", false).put("err", "$what needs the agent's own page (web app), not an installed app")

    private fun shell(vararg cmd: String): JSONObject = ShizukuBridge.exec(cmd.map { it }.toTypedArray())

    fun tap(x: Float, y: Float, holdMs: Long = 0): JSONObject {
        if (!AgentDisplay.active()) return noScreen()
        if (mode == "app") {
            val id = AgentDisplay.displayId().toString()
            return if (holdMs > 0) shell("input", "-d", id, "swipe", x.toString(), y.toString(), x.toString(), y.toString(), holdMs.toString())
            else shell("input", "-d", id, "tap", x.toString(), y.toString())
        }
        return gestureOwn(listOf(x to y, x to y), if (holdMs > 0) holdMs else 60)
    }

    fun swipe(x1: Float, y1: Float, x2: Float, y2: Float, ms: Long): JSONObject {
        if (!AgentDisplay.active()) return noScreen()
        if (mode == "app") {
            val id = AgentDisplay.displayId().toString()
            return shell("input", "-d", id, "swipe", x1.toString(), y1.toString(), x2.toString(), y2.toString(), ms.coerceIn(80, 5000).toString())
        }
        return gestureOwn(listOf(x1 to y1, x2 to y2), ms)
    }

    /** Synthetic touches on the agent's own WebView: the app may inject them, no system rights needed. */
    private fun gestureOwn(points: List<Pair<Float, Float>>, durationMs: Long): JSONObject {
        val act = AgentWebActivity.instance ?: return noPage()
        val latch = CountDownLatch(1)
        val ui = Handler(Looper.getMainLooper())
        val steps = 8
        val dur = durationMs.coerceIn(40, 5000)
        val (ax, ay) = points.first()
        val (bx, by) = points.last()
        val downAt = SystemClock.uptimeMillis()
        fun send(action: Int, px: Float, py: Float) {
            val v = act.view() ?: return
            val ev = MotionEvent.obtain(downAt, SystemClock.uptimeMillis(), action, px, py, 0)
            try { v.dispatchTouchEvent(ev) } catch (_: Exception) {} finally { ev.recycle() }
        }
        ui.post {
            if (act.view() == null) { latch.countDown(); return@post }
            send(MotionEvent.ACTION_DOWN, ax, ay)
            for (i in 1..steps) {
                val last = i == steps
                val k = i.toFloat() / steps
                ui.postDelayed({
                    try { send(if (last) MotionEvent.ACTION_UP else MotionEvent.ACTION_MOVE, ax + (bx - ax) * k, ay + (by - ay) * k) } catch (_: Exception) {}
                    if (last) latch.countDown()
                }, dur * i / steps)
            }
        }
        latch.await(dur + 3000, TimeUnit.MILLISECONDS)
        return JSONObject().put("ok", true)
    }

    fun scroll(dir: String): JSONObject {
        if (!AgentDisplay.active()) return noScreen()
        val up = dir.equals("up", true) || dir == "-1"
        if (mode == "app") {
            val cx = AgentDisplay.WIDTH / 2f
            val y0 = if (up) AgentDisplay.HEIGHT * 0.3f else AgentDisplay.HEIGHT * 0.7f
            val y1 = if (up) AgentDisplay.HEIGHT * 0.7f else AgentDisplay.HEIGHT * 0.3f
            return swipe(cx, y0, cx, y1, 350)
        }
        val dy = (if (up) -1 else 1) * (AgentDisplay.HEIGHT / 2)
        return eval(SCROLL_JS.replace("DY", dy.toString())).put("scrolled", dy)
    }

    fun click(selector: String): JSONObject {
        if (selector.isEmpty()) return JSONObject().put("ok", false).put("err", "empty selector")
        if (mode == "app") return ownOnly("click by selector")
        val js = "(function(){const el=document.querySelector(" + JSONObject.quote(selector) +
            ");if(!el)return 'not found';el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();" +
            "return Math.round(r.x+r.width/2)+','+Math.round(r.y+r.height/2)})()"
        val r = eval(js)
        val res = r.opt("result")?.toString() ?: ""
        if (!res.contains(',')) return JSONObject().put("ok", false).put("err", "element not found: $selector")
        val parts = res.split(',')
        val x = parts[0].trim().toFloatOrNull() ?: return JSONObject().put("ok", false).put("err", "bad position: $res")
        val y = parts[1].trim().toFloatOrNull() ?: return JSONObject().put("ok", false).put("err", "bad position: $res")
        return tap(x, y)
    }

    fun type(text: String): JSONObject {
        if (!AgentDisplay.active()) return noScreen()
        if (mode == "app") {
            if (text.any { it.code > 127 }) {
                return JSONObject().put("ok", false).put("err", "an installed app on the agent screen accepts ASCII only; use the agent's own page for other text")
            }
            val id = AgentDisplay.displayId().toString()
            return shell("input", "-d", id, "text", text)
        }
        return eval(TYPE_JS.replace("TEXT", JSONObject.quote(text)))
    }

    private fun key(code: Int): JSONObject {
        val id = AgentDisplay.displayId().toString()
        return shell("input", "-d", id, "keyevent", code.toString())
    }

    fun back(): JSONObject {
        if (!AgentDisplay.active()) return noScreen()
        if (mode == "app") return key(4)
        return onWeb { it.goBack() }
    }

    fun forward(): JSONObject {
        if (mode == "app") return ownOnly("forward")
        return onWeb { it.goForward() }
    }

    fun reload(): JSONObject {
        if (mode == "app") return ownOnly("reload")
        return onWeb { it.reload() }
    }

    fun home(): JSONObject {
        if (!AgentDisplay.active()) return noScreen()
        if (mode == "app") return key(3)
        return JSONObject().put("ok", true).put("note", "the agent's own page has no home screen")
    }

    private fun onWeb(block: (android.webkit.WebView) -> Unit): JSONObject {
        val act = AgentWebActivity.instance ?: return noPage()
        val latch = CountDownLatch(1)
        act.runOnUiThread {
            try { act.view()?.let(block) } catch (_: Exception) {}
            latch.countDown()
        }
        latch.await(5, TimeUnit.SECONDS)
        return JSONObject().put("ok", true).put("url", AgentWebActivity.loadedUrl)
    }

    // ---------- reading ----------

    fun eval(js: String): JSONObject {
        val act = AgentWebActivity.instance ?: return noPage()
        if (js.isEmpty()) return JSONObject().put("ok", false).put("err", "empty script")
        val latch = CountDownLatch(1)
        var raw: String? = null
        act.runOnUiThread {
            try {
                val v = act.view()
                if (v == null) { latch.countDown(); return@runOnUiThread }
                v.evaluateJavascript(js) { value -> raw = value; latch.countDown() }
            } catch (_: Exception) { latch.countDown() }
        }
        if (!latch.await(10, TimeUnit.SECONDS)) return JSONObject().put("ok", false).put("err", "eval timeout")
        val r = raw ?: "null"
        val value = try { JSONTokener(r).nextValue() } catch (_: Exception) { r }
        return JSONObject().put("ok", true).put("result", value)
    }

    fun read(): JSONObject {
        if (!AgentDisplay.active()) return noScreen()
        if (mode == "app") return ownOnly("read").put("hint", "use `screen shot` or `screen see` for an installed app")
        if (AgentWebActivity.instance == null) return noPage()
        val end = System.currentTimeMillis() + 10_000
        while (!AgentWebActivity.ready && System.currentTimeMillis() < end) Thread.sleep(150)
        val r = eval(READ_JS)
        val res = r.opt("result")
        val obj = when (res) {
            is String -> try { JSONObject(res) } catch (_: Exception) { JSONObject().put("text", res) }
            is JSONObject -> res
            else -> JSONObject()
        }
        return obj.put("ok", true).put("ready", AgentWebActivity.ready)
    }

    fun shot(c: Context, uid: String, path: String): JSONObject {
        if (!AgentDisplay.active()) return noScreen()
        val p = path.ifEmpty { "/sdcard/Download/OCM/screens/agent_" + System.currentTimeMillis() + ".jpg" }
        return AgentDisplay.save(c, uid, p, p.endsWith(".jpg", true) || p.endsWith(".jpeg", true))
    }

    fun close(): JSONObject {
        val act = AgentWebActivity.instance
        if (act != null) {
            val latch = CountDownLatch(1)
            act.runOnUiThread { try { act.finish() } catch (_: Exception) {}; latch.countDown() }
            latch.await(2, TimeUnit.SECONDS)
            // the page is going away: a later `open` must start a fresh window, not reuse this one
            AgentWebActivity.instance = null
        }
        AgentDisplay.release()
        mode = ""
        appPackage = ""
        return JSONObject().put("ok", true)
    }
}

/** Shizuku (shell rights without a computer): availability, permission and one-shot shell commands. */
object ShizukuBridge {
    private const val REQUEST_CODE = 0x0C4
    private const val PACKAGE = "moe.shizuku.privileged.api"

    @Volatile private var binder: IBinder? = null
    @Volatile private var connecting = false

    fun installed(c: Context): Boolean = try { c.packageManager.getPackageInfo(PACKAGE, 0); true } catch (_: Exception) { false }

    /** no_app | not_running | no_permission | ready */
    fun state(c: Context): String = try {
        when {
            !installed(c) -> "no_app"
            !Shizuku.pingBinder() -> "not_running"
            Shizuku.checkSelfPermission() != PackageManager.PERMISSION_GRANTED -> "no_permission"
            else -> "ready"
        }
    } catch (_: Throwable) { "not_running" }

    fun requestPermission() { try { Shizuku.requestPermission(REQUEST_CODE) } catch (_: Throwable) {} }

    fun openApp(c: Context) {
        try {
            val i = c.packageManager.getLaunchIntentForPackage(PACKAGE) ?: return
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            c.startActivity(i)
        } catch (_: Exception) {}
    }

    /** Starts the shell service in a Shizuku process and waits until it answers. */
    fun connect(c: Context): Boolean {
        if (binder != null) return true
        if (connecting || state(c) != "ready") return false
        connecting = true
        return try {
            val args = Shizuku.UserServiceArgs(ComponentName(c, ShellService::class.java)).daemon(true).tag("ocm-shell")
            Shizuku.bindUserService(args, object : ServiceConnection {
                override fun onServiceConnected(name: ComponentName?, service: IBinder?) { binder = service; connecting = false }
                override fun onServiceDisconnected(name: ComponentName?) { binder = null }
                override fun onBindingDied(name: ComponentName?) { binder = null; connecting = false }
            })
            val end = System.currentTimeMillis() + 6000
            while (binder == null && System.currentTimeMillis() < end) Thread.sleep(100)
            binder != null
        } catch (_: Throwable) {
            connecting = false
            false
        }
    }

    fun exec(cmd: Array<String>, timeoutMs: Long = 15_000): JSONObject {
        val b = binder ?: return JSONObject().put("ok", false).put("err", "shizuku shell is not connected")
        var data: Parcel? = null
        var reply: Parcel? = null
        return try {
            data = Parcel.obtain()
            reply = Parcel.obtain()
            data.writeInterfaceToken(ShellService.DESCRIPTOR)
            data.writeStringArray(cmd)
            data.writeLong(timeoutMs)
            if (!ShizukuBinderWrapper(b).transact(ShellService.CODE_EXEC, data, reply, 0)) {
                return JSONObject().put("ok", false).put("err", "shizuku transact failed")
            }
            reply.readException()
            val exit = reply.readInt()
            val out = reply.readString() ?: ""
            JSONObject().put("ok", exit == 0 && !out.contains("Error:")).put("exit", exit).put("out", out.take(4000))
        } catch (e: Throwable) {
            JSONObject().put("ok", false).put("err", e.message ?: "exec failed")
        } finally {
            data?.recycle()
            reply?.recycle()
        }
    }
}

package app.opencode_by_omma

import android.content.Context
import org.json.JSONObject

/**
 * Shared-screen turn-taking.
 *
 * The agent and the user look at one display, so the agent may only touch it while the user is not.
 * Every agent command waits until the user has been idle for [idleMs]; when the agent starts a new
 * sequence the app the user was in is remembered, and `phone done` brings it back.
 */
object PhoneTurn {
    private const val DEFAULT_IDLE_SEC = 15L
    private const val SEQUENCE_GAP_MS = 20_000L

    @Volatile private var active = false
    @Volatile private var returnPackage = ""
    @Volatile private var lastAgentAt = 0L

    fun enabled(c: Context): Boolean = Prefs.flag(c, "phone_turn_mode", true)

    fun idleSec(c: Context): Long =
        (Prefs.get(c, "phone_idle_sec", DEFAULT_IDLE_SEC.toString()).toLongOrNull() ?: DEFAULT_IDLE_SEC).coerceIn(3, 300)

    fun idleMs(c: Context): Long = idleSec(c) * 1000L

    /**
     * Blocks the calling worker thread until the user stopped touching the screen.
     * Returns null when the agent may act, or the error to answer with.
     */
    fun await(c: Context, timeoutMs: Long = 45_000): JSONObject? {
        if (!enabled(c)) return null
        val svc = PhoneAccessibilityService.instance ?: return null
        val need = idleMs(c)
        val end = System.currentTimeMillis() + timeoutMs
        while (true) {
            val idle = svc.userIdleMs()
            if (idle >= need) break
            if (System.currentTimeMillis() >= end) {
                return JSONObject()
                    .put("ok", false)
                    .put("err", "user_active")
                    .put("idle_ms", idle)
                    .put("need_ms", need)
                    .put("hint", "The user is using the phone. Wait and retry, or work on `screen` (the agent's own display).")
            }
            Thread.sleep(200)
        }
        begin(c, svc)
        return null
    }

    private fun begin(c: Context, svc: PhoneAccessibilityService) {
        val now = System.currentTimeMillis()
        if (!active || now - lastAgentAt > SEQUENCE_GAP_MS) {
            // a new sequence: remember where the user was so `done` can bring them back
            returnPackage = svc.lastPackage.ifEmpty { svc.userPackage }
        }
        active = true
        lastAgentAt = now
        if (!Prefs.flag(c, "agent_on_screen", false)) Prefs.putFlag(c, "agent_on_screen", true)
        Prefs.put(c, "agent_on_screen_at", now.toString())
    }

    /** Extends the current sequence after each agent command. */
    fun touch() { if (active) lastAgentAt = System.currentTimeMillis() }

    fun onScreen(c: Context): Boolean = Prefs.flag(c, "agent_on_screen", false)

    /** The agent finished its sequence: optionally bring the user back to the app they were in. */
    fun finish(c: Context, restore: Boolean): JSONObject {
        val pkg = returnPackage
        active = false
        returnPackage = ""
        Prefs.putFlag(c, "agent_on_screen", false)
        if (!restore || pkg.isEmpty()) return JSONObject().put("ok", true).put("restored", false)
        val svc = PhoneAccessibilityService.instance
        if (svc != null && svc.lastPackage == pkg) return JSONObject().put("ok", true).put("restored", false)
        svc?.markAgent(4000)
        return PhoneControl.openPackage(c, pkg).put("restored", true)
    }
}

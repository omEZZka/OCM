package app.opencode_by_omma

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.sin

object Notifier {
    const val DONE = "done"
    const val ACTION = "action"
    const val QUOTA = "quota"
    const val MEDIA = "media"
    const val IP_ROTATE = "ip_rotate"

    /**
     * True while the full-screen voice chat is open (set from JS via OC.setVoiceChatActive).
     * The user is already looking at the conversation and hearing the answer, so event
     * notifications and chimes would only talk over the voice: [event] and [beep] drop
     * everything while this is set, with no queue to replay after the chat closes.
     * The ongoing foreground-service notification ([runtime]/[updateRuntime]) is not affected.
     */
    @Volatile var voiceChatActive = false
        private set

    fun setVoiceChatActive(c: Context, active: Boolean) {
        voiceChatActive = active
        Log.i("OCM-NOTIFY", "voiceChatActive=$active")
        if (active) {
            // Clear event notifications posted just before the chat opened, so the shade
            // does not greet the user with stale "done/action/quota" entries afterwards.
            try {
                val nm = NotificationManagerCompat.from(c)
                listOf(DONE, ACTION, QUOTA).forEach { nm.cancel(eventId(it)) }
            } catch (_: Exception) {}
        }
    }

    private fun eventId(kind: String) = 10 + kind.hashCode() % 1000

    fun ensureChannels(c: Context) {
        val nm = c.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel("runtime", "Фоновая служба", NotificationManager.IMPORTANCE_LOW))
        listOf(DONE to "Задача завершена", ACTION to "Требуется действие", QUOTA to "Квота исчерпана", MEDIA to "Медиа готово", IP_ROTATE to "Смена IP (WARP)").forEach { (id, name) ->
            // Sound is played by Notifier.beep so each event has its own pleasant harmonic chime
            nm.createNotificationChannel(NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH).apply { setSound(null, null) })
        }
    }

    private fun open(c: Context, sessionId: String = "") = PendingIntent.getActivity(
        c, if (sessionId.isEmpty()) 0 else sessionId.hashCode(),
        Intent(c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra("widget_action", "open_chat")
            .putExtra("widget_session", sessionId),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )

    fun runtime(c: Context, text: String): Notification =
        NotificationCompat.Builder(c, "runtime")
            .setSmallIcon(R.drawable.ic_stat_liry)
            .setContentTitle("Liry Code")
            .setContentText(text)
            .setOngoing(true)
            .setContentIntent(open(c))
            .build()

    fun updateRuntime(c: Context, text: String) {
        try { NotificationManagerCompat.from(c).notify(1, runtime(c, text)) } catch (_: SecurityException) {}
    }

    private var lastProgress = 0L

    /** Live progress of a multimodal run: "role 2 of 4" plus a determinate bar. */
    fun progress(c: Context, phase: String, done: Int, total: Int, sessionId: String = "") {
        val now = System.currentTimeMillis()
        if (now - lastProgress < 900 && done < total) return
        lastProgress = now
        if (total <= 0) { cancelProgress(c); return }
        val text = if (phase.isNotEmpty()) "$phase · $done/$total" else "$done/$total"
        val b = NotificationCompat.Builder(c, DONE)
            .setSmallIcon(R.drawable.ic_stat_liry)
            .setContentTitle("Мультимедиа")
            .setContentText(text)
            .setOngoing(done < total)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setProgress(total, done, false)
            .setContentIntent(open(c, sessionId))
        try { NotificationManagerCompat.from(c).notify(9, b.build()) } catch (_: SecurityException) {}
    }

    fun cancelProgress(c: Context) {
        lastProgress = 0L
        try { NotificationManagerCompat.from(c).cancel(9) } catch (_: SecurityException) {}
    }

    fun event(c: Context, kind: String, title: String, text: String, sessionId: String = "", sessionTitle: String = "", permissionId: String = "", questionId: String = "") {
        // Single gate for every caller (service watcher, JS bridge): no notification,
        // no chime, nothing queued while the voice chat is open.
        if (voiceChatActive) { Log.i("OCM-NOTIFY", "dropped $kind event: voice chat active"); return }
        if (!Prefs.flag(c, "snd_$kind")) return
        beep(kind)
        val id = 10 + (((kind + "#" + sessionId).hashCode() and 0x7fffffff) % 100_000)
        val prefix = if (kind == ACTION) {
            when {
                questionId.isNotEmpty() -> "@ "
                permissionId.isNotEmpty() -> "! "
                else -> "! "
            }
        } else ""
        val shownTitle = if (sessionTitle.isNotEmpty()) prefix + sessionTitle else prefix + title
        val b = NotificationCompat.Builder(c, kind)
            .setSmallIcon(R.drawable.ic_stat_liry)
            .setContentTitle(shownTitle)
            .setContentText(text)
            .setAutoCancel(true)
            .setContentIntent(open(c, sessionId))
            .setCategory(NotificationCompat.CATEGORY_EVENT)
        if (sessionId.isNotEmpty() || kind == ACTION || kind == DONE || kind == QUOTA || kind == IP_ROTATE) {
            b.addAction(0, "Открыть", open(c, sessionId))
        }
        try { NotificationManagerCompat.from(c).notify(id, b.build()) } catch (_: SecurityException) {}
    }

    /** WARP rotated the exit IP (usually after hitting a provider quota). */
    fun ipRotated(c: Context, text: String, sessionId: String = "", sessionTitle: String = "") {
        event(c, IP_ROTATE, "Смена IP (WARP)", text, sessionId, sessionTitle)
    }

    /** Media job finished: tapping opens the app. */
    fun media(c: Context, title: String, text: String) {
        if (!Prefs.flag(c, "snd_media", true)) return
        val b = NotificationCompat.Builder(c, MEDIA)
            .setSmallIcon(R.drawable.ic_stat_liry)
            .setContentTitle(title)
            .setContentText(text)
            .setAutoCancel(true)
            .setContentIntent(open(c))
        try { NotificationManagerCompat.from(c).notify(11, b.build()) } catch (_: SecurityException) {}
    }

    fun beep(kind: String) {
        // Gated unconditionally, including OC.testSound: that bridge call is not only the
        // settings preview (unreachable under the full-screen voice chat anyway), JS also
        // uses it as the actual quota/event chime, which must stay silent in voice chat.
        if (voiceChatActive) { Log.i("OCM-NOTIFY", "dropped $kind beep: voice chat active"); return }
        Thread {
            try {
                playChime(kind)
            } catch (_: Exception) {}
        }.start()
    }

    /**
     * Synthesizes soft, melodious acoustic bell and chime tones with gentle attack and warm decay.
     * Replaces harsh telephony DTMF dial-tones with harmonious chords.
     */
    private fun playChime(kind: String) {
        val sampleRate = 44100

        data class Tone(val freq: Double, val durationMs: Int, val gapMs: Int = 0)

        val tones = when (kind) {
            DONE -> listOf(
                // те же мягкие ноты, что и в голосовом режиме: E5 -> A5
                Tone(659.25, 260, 0),
                Tone(880.00, 520, 0)
            )
            ACTION -> listOf(
                Tone(784.00, 110, 30), // G5
                Tone(1046.50, 280, 0)  // C6 pleasant prompt
            )
            QUOTA -> listOf(
                Tone(587.33, 150, 30), // D5 mellow low
                Tone(493.88, 320, 0)   // B4 soft descending note
            )
            else -> listOf(
                Tone(523.25, 180, 0)
            )
        }

        val totalMs = tones.sumOf { it.durationMs + it.gapMs }
        val totalSamples = (sampleRate * totalMs) / 1000
        val pcm = ShortArray(totalSamples)

        var offset = 0
        for (tone in tones) {
            val noteSamples = (sampleRate * tone.durationMs) / 1000
            val attackSamples = (sampleRate * 0.028).toInt()
            val decayRate = 4.2 / noteSamples

            for (i in 0 until noteSamples) {
                val t = i.toDouble() / sampleRate
                // Тот же тембр, что у звуков интерфейса: синус и тихая октава
                val wave = sin(2.0 * PI * tone.freq * t) +
                        0.16 * sin(4.0 * PI * tone.freq * t)

                val env = if (i < attackSamples) {
                    i.toDouble() / attackSamples
                } else {
                    exp(-(i - attackSamples) * decayRate)
                }

                val sample = (wave * env * 3800.0).coerceIn(-32767.0, 32767.0).toInt().toShort()
                if (offset + i < pcm.size) {
                    pcm[offset + i] = sample
                }
            }
            offset += noteSamples + (sampleRate * tone.gapMs) / 1000
        }

        val track = AudioTrack.Builder()
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
            )
            .setAudioFormat(
                AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(sampleRate)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build()
            )
            .setBufferSizeInBytes(pcm.size * 2)
            .setTransferMode(AudioTrack.MODE_STATIC)
            .build()

        track.write(pcm, 0, pcm.size)
        track.play()
        Thread.sleep(totalMs.toLong() + 50L)
        track.stop()
        track.release()
    }
}

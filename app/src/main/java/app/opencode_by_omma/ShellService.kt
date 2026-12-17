package app.opencode_by_omma

import android.os.Binder
import android.os.Parcel
import java.io.File
import java.util.concurrent.TimeUnit

/**
 * Runs inside a process started by Shizuku (shell uid), so the commands it starts have shell rights.
 * The app sends one command at a time: [CODE_EXEC] with a string array and a timeout.
 */
class ShellService : Binder() {
    companion object {
        const val DESCRIPTOR = "app.opencode_by_omma.ShellService"
        const val CODE_EXEC = 1
    }

    override fun onTransact(code: Int, data: Parcel, reply: Parcel?, flags: Int): Boolean {
        if (code != CODE_EXEC) return super.onTransact(code, data, reply, flags)
        return try {
            data.enforceInterface(DESCRIPTOR)
            val cmd = data.createStringArray() ?: emptyArray()
            val timeout = data.readLong()
            val (exit, out) = exec(cmd, timeout)
            reply?.writeNoException()
            reply?.writeInt(exit)
            reply?.writeString(out)
            true
        } catch (e: Exception) {
            try { reply?.writeException(RuntimeException(e.message ?: "exec failed")) } catch (_: Exception) {}
            true
        }
    }

    private fun exec(cmd: Array<String>, timeoutMs: Long): Pair<Int, String> {
        if (cmd.isEmpty()) return -1 to "empty command"
        val p = try {
            ProcessBuilder(*cmd).redirectErrorStream(true).directory(File("/")).start()
        } catch (e: Exception) {
            return -1 to (e.message ?: "start failed")
        }
        val out = StringBuilder()
        val reader = Thread {
            try {
                p.inputStream.bufferedReader().use { r ->
                    val buf = CharArray(4096)
                    while (true) {
                        val n = r.read(buf)
                        if (n <= 0) break
                        synchronized(out) { out.append(buf, 0, n) }
                    }
                }
            } catch (_: Exception) {}
        }
        reader.isDaemon = true
        reader.start()
        val finished = p.waitFor(timeoutMs.coerceIn(500, 120_000), TimeUnit.MILLISECONDS)
        if (!finished) {
            try { p.destroyForcibly() } catch (_: Exception) {}
            reader.join(500)
            return -2 to (synchronized(out) { out.toString() } + "\n[timeout]")
        }
        reader.join(1000)
        val exit = try { p.exitValue() } catch (_: Exception) { -1 }
        return exit to synchronized(out) { out.toString() }
    }
}

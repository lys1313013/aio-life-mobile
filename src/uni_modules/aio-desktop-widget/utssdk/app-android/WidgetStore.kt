package uts.sdk.modules.aioDesktopWidget

import android.app.job.JobInfo
import android.app.job.JobScheduler
import android.appwidget.AppWidgetManager
import android.content.*
import android.database.Cursor
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import org.json.JSONArray
import org.json.JSONObject
import java.net.URL
import java.util.Calendar
import java.util.UUID

// 所有读写在 :widgetProvider 中串行提交。网络请求不占用锁。
class WidgetStore : ContentProvider() {
    override fun onCreate() = true
    override fun call(method: String, arg: String?, extras: Bundle?): Bundle {
        val result = WidgetState.command(requireNotNull(context), method, arg.orEmpty(), extras?.getString("base").orEmpty())
        return Bundle().apply { putString("result", result) }
    }
    override fun query(uri: Uri, fields: Array<out String>?, where: String?, args: Array<out String>?, order: String?): Cursor? = null
    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun update(uri: Uri, values: ContentValues?, where: String?, args: Array<out String>?) = 0
    override fun delete(uri: Uri, where: String?, args: Array<out String>?) = 0
    override fun getType(uri: Uri): String? = null
}

internal object WidgetState {
    const val FETCH = 173801
    const val EXPIRE = 173802
    private const val ACCESS_TTL = 40 * 60000L
    private const val REFRESH = 5 * 60000L
    @Volatile private var revision = 0L
    private var queuedAt = 0L
    private var lastExposure: Long? = null
    private var foreground: Pair<String, String>? = null
    private fun Context.prefs() = getSharedPreferences("aio-time-widget", Context.MODE_PRIVATE)
    private fun Context.jobs() = getSystemService(JobScheduler::class.java)
    private fun Context.ids() = AppWidgetManager.getInstance(this).getAppWidgetIds(ComponentName(this, TimeWidget::class.java))
    private fun Context.paint(state: String, data: JSONObject? = null) {
        val ids = ids()
        val generation = prefs().getString("generation", "").orEmpty()
        EntryBook.invalidateSessions(ids, generation, data != null)
        if (ids.isNotEmpty()) renderTime(this, ids, state, data, generation)
    }

    private fun Context.reset(state: String) {
        revision++
        queuedAt = 0
        foreground = null
        jobs().cancel(FETCH)
        jobs().cancel(EXPIRE)
        val prefs = prefs()
        val forget = prefs.contains("secret")
        prefs.edit().clear().putString("state", state).commit()
        lastExposure = null
        if (forget) runCatching { WidgetSession.forget() }
        paint(state)
    }

    private fun Context.snapshot(now: Calendar): JSONObject? {
        val prefs = prefs()
        val raw = prefs.getString("snapshot", null) ?: return null
        val data = runCatching { JSONObject(raw) }.getOrNull() ?: return null
        return data.takeIf {
            it.optJSONArray("rows") != null && it.optJSONArray("groups") != null &&
                it.optString("date") == dayKey(now) && it.optString("zone") == now.timeZone.id &&
                now.timeInMillis in it.optLong("at") until prefs.getLong("expiry", 0)
        }
    }

    private fun Context.schedule(id: Int, delay: Long) {
        val job = JobInfo.Builder(id, ComponentName(this, TimeJob::class.java))
            .setMinimumLatency(delay).setOverrideDeadline(delay + 1000).build()
        check(jobs().schedule(job) == JobScheduler.RESULT_SUCCESS)
    }

    // 草稿只存在于组件进程，发请求前核对授权代次、实例和快照有效期。
    @Synchronized fun canEnter(ctx: Context, id: Int, generation: String): Boolean = with(ctx) {
        val p = prefs()
        generation.isNotEmpty() && p.getString("generation", null) == generation &&
            p.contains("secret") && id in ids() && snapshot(Calendar.getInstance()) != null
    }

    @Synchronized fun entryApi(ctx: Context, current: () -> Boolean): WidgetApi {
        check(current())
        val p = ctx.prefs()
        return WidgetApi(p.getString("base", "")!!, WidgetSession.open(p.getString("secret", "")!!), current)
    }

    @Synchronized fun rowData(ctx: Context, id: Int, owner: String): JSONArray =
        if (!canEnter(ctx, id, owner)) JSONArray()
        else ctx.snapshot(Calendar.getInstance())?.getJSONArray("rows") ?: JSONArray()

    @Synchronized fun entryDenied(ctx: Context, reason: Exception) {
        ctx.reset(if (reason is SignedOut) "signedOut" else "locked")
    }

    @Synchronized fun entrySaved(ctx: Context) {
        ctx.prefs().edit().putBoolean("written", true).apply()
        command(ctx, "write")
    }

    @Synchronized fun command(ctx: Context, method: String, arg: String = "", base: String = ""): String = with(ctx) {
        val p = prefs()
        if (method == "exposure") {
            val elapsed = SystemClock.elapsedRealtime()
            if (lastExposure?.let { elapsed - it < REFRESH } == true) return "throttled"
            lastExposure = elapsed
        }
        val enabled = p.contains("secret")
        val state = p.getString("state", "disabled").orEmpty()
        val now = Calendar.getInstance()
        if (method == "clear" || method == "disable" || ids().isEmpty()) {
            reset(if (method == "clear") "signedOut" else "disabled")
            return "disabled"
        }
        if (method == "status") return if (enabled) "enabled" else state
        // App 回前台消费写入通知之前，不能让之前发出的单日查询覆盖桌面新记录。
        if (method == "sync" && p.getBoolean("written", false)) return "pending"
        if (method == "consumeWrite") {
            if (!enabled || !p.getBoolean("written", false)) return ""
            p.edit().remove("written").apply()
            return "written"
        }
        if (method == "retry") {
            if (!enabled || arg.isBlank() || arg != p.getString("generation", null)) return "ignored"
            if (now.timeInMillis - queuedAt in 0 until 65000L) return "pending"
        }
        if (method == "take") {
            val action = arg.substringAfter(':')
            if (action == "setup") return if (enabled) "" else "setup"
            if (!enabled || arg.substringBefore(':') != p.getString("generation", null)) return ""
            return when {
                action == "day" -> action
                action.startsWith("edit:") -> {
                    val rows = snapshot(now)?.getJSONArray("rows") ?: return "day"
                    val id = action.substringAfter(':')
                    if ((0 until rows.length()).any { rows.getJSONObject(it).getString("id") == id }) action else "day"
                }
                else -> ""
            }
        }
        if (method == "enable") {
            require(arg.isNotBlank() && URL(base).let { it.protocol == "https" && it.userInfo == null && it.host.isNotBlank() })
            reset("disabled")
            val secret = WidgetSession.seal(arg)
            check(p.edit().putString("secret", secret).putString("base", base)
                .putString("generation", UUID.randomUUID().toString()).putString("state", "loading").commit())
        } else if (!enabled) {
            if (method == "session" && arg.isEmpty() && state != "signedOut") reset("signedOut")
            else if (method == "session" && arg.isNotEmpty() && state == "signedOut") reset("disabled")
            else if (method == "update" || method == "exposure") paint(state)
            return state
        } else if (method == "session" && (base != p.getString("base", "") ||
                runCatching { WidgetSession.open(p.getString("secret", "")!!) }.getOrNull() != arg)) {
            reset(if (arg.isBlank()) "signedOut" else "disabled")
            return "disabled"
        }
        // 权限变化立即清屏。普通保存时保留同日有效快照，避免卡片在加载时闪动。
        val invalidate = method in setOf("security", "clock")
        val force = invalidate || method in setOf("retry", "sync", "write")
        val data = if (invalidate) null else snapshot(now)
        if (data == null) p.edit().remove("snapshot").apply()
        if (method == "expire") {
            if (data == null) paint("expired")
            return "enabled"
        }
        if (method == "resize") {
            val display = when {
                data != null -> state
                queuedAt != 0L -> "loading"
                state == "error" -> "error"
                else -> "expired"
            }
            paint(display, data)
            return "enabled"
        }
        if (data != null && !force && now.timeInMillis - data.getLong("at") < REFRESH) {
            paint(state, data)
            return "enabled"
        }
        if (!force && now.timeInMillis - queuedAt in 0 until 65000L) {
            if (method == "update") paint(if (data == null) "loading" else state, data)
            return "enabled"
        }
        revision++
        foreground = if (method == "sync" && arg.isNotEmpty()) dayKey(now) to arg else null
        queuedAt = now.timeInMillis
        paint(if (data == null || method == "retry") "loading" else state, data)
        try { schedule(FETCH, 0) } catch (_: Exception) {
            queuedAt = 0
            paint("error", data)
            return "error"
        }
        return "enabled"
    }

    fun fetch(ctx: Context, active: () -> Boolean) = with(ctx) {
        val p = prefs()
        val version = revision
        val start = Calendar.getInstance()
        val day = dayKey(start)
        fun current(): Boolean {
            val now = Calendar.getInstance()
            return active() && version == revision && day == dayKey(now) && now.timeZone.id == start.timeZone.id
        }
        var authorized = false
        try {
            val secret = p.getString("secret", null) ?: return
            val api = WidgetApi(p.getString("base", "")!!, WidgetSession.open(secret), ::current)
            val visual = api.authorize()
            authorized = true
            val categories = api.get("/timeTrackerCategory/all") as JSONArray
            val fromApp = synchronized(this@WidgetState) {
                if (!current()) return
                foreground?.takeIf { it.first == day }?.second.also { foreground = null }
            }
            val rows = if (fromApp != null) JSONArray(fromApp) else api.get("/timeRecord/query?date=$day") as JSONArray
            val data = summarize(day, Calendar.getInstance(), rows, categories)
            data.put("menuIcon", visual?.opt("icon") as? String)
                .put("menuColor", visual?.opt("iconColor") as? String)
            synchronized(this@WidgetState) {
                if (!current() || ids().isEmpty()) return
                val midnight = (start.clone() as Calendar).apply {
                    add(Calendar.DAY_OF_YEAR, 1)
                    set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
                }
                val expiry = minOf(start.timeInMillis + ACCESS_TTL, midnight.timeInMillis)
                schedule(EXPIRE, maxOf(0, expiry - System.currentTimeMillis()))
                p.edit().putString("snapshot", data.toString()).putLong("expiry", expiry).putString("state", "ready").commit()
                paint("ready", data)
            }
        } catch (e: Exception) {
            synchronized(this@WidgetState) {
                if (!current()) return
                when (e) {
                    is SignedOut -> reset("signedOut")
                    is Restricted -> reset("locked")
                    else -> {
                        if (!authorized) p.edit().remove("snapshot").apply()
                        p.edit().putString("state", "error").apply()
                        paint("error", snapshot(Calendar.getInstance()))
                    }
                }
            }
        } finally {
            synchronized(this@WidgetState) {
                if (version == revision) {
                    queuedAt = 0
                    foreground = null
                    if (active() && !current()) command(ctx, "clock")
                }
            }
        }
    }
}

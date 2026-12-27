package uts.sdk.modules.aioDesktopWidget

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.os.PersistableBundle
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

internal enum class EntryPhase { LOADING, READY, FAILED, FULL, SAVING }

internal class EntrySession(val id: Int, val owner: String, var observer: (() -> Unit)?) {
    val date = dayKey(Calendar.getInstance())
    val zone = Calendar.getInstance().timeZone.id
    var phase = EntryPhase.LOADING
    var entry: TimeEntry? = null
    var error = ""
    var operation = ""
    val working get() = phase == EntryPhase.LOADING || phase == EntryPhase.SAVING

    fun notifyView() {
        observer?.let { Handler(Looper.getMainLooper()).post(it) }
    }
}

// 与 WidgetState 使用同一把锁，远程调用只在工作线程上执行。每个实例独立保留草稿。
internal object EntryBook {
    private val sessions = mutableMapOf<Int, EntrySession>()

    fun invalidateSessions(ids: IntArray, owner: String, available: Boolean) = synchronized(WidgetState) {
        val now = Calendar.getInstance()
        for (s in sessions.values.toList()) {
            if (!available || s.owner != owner || s.id !in ids ||
                dayKey(now) != s.date || now.timeZone.id != s.zone) {
                sessions.remove(s.id)
                s.notifyView()
            }
        }
    }

    fun current(ctx: Context, s: EntrySession): Boolean = synchronized(WidgetState) {
        val now = Calendar.getInstance()
        sessions[s.id] === s && s.date == dayKey(now) && s.zone == now.timeZone.id &&
            WidgetState.canEnter(ctx, s.id, s.owner)
    }

    fun openDialog(ctx: Context, intent: Intent, observer: () -> Unit): EntrySession? = synchronized(WidgetState) {
        val id = intent.getIntExtra("widget", -1)
        val owner = intent.getStringExtra("owner").orEmpty()
        if (sessions.containsKey(id) || !WidgetState.canEnter(ctx, id, owner)) return@synchronized null
        val s = EntrySession(id, owner, observer)
        sessions[id] = s
        enqueue(ctx, s, false)
        s
    }

    fun retryDialog(ctx: Context, s: EntrySession) = synchronized(WidgetState) {
        if (current(ctx, s) && s.phase == EntryPhase.FAILED) enqueue(ctx, s, false)
    }

    fun closeDialog(s: EntrySession) = synchronized(WidgetState) {
        s.observer = null
        if (sessions[s.id] === s && s.phase != EntryPhase.SAVING) sessions.remove(s.id)
    }

    fun save(ctx: Context, s: EntrySession, entry: TimeEntry): Boolean = synchronized(WidgetState) {
        if (!current(ctx, s) || s.phase != EntryPhase.READY || entry.date != s.date) return@synchronized false
        s.entry = entry
        enqueue(ctx, s, true)
        true
    }

    private fun enqueue(ctx: Context, s: EntrySession, save: Boolean) {
        s.phase = if (save) EntryPhase.SAVING else EntryPhase.LOADING
        s.error = ""
        s.operation = UUID.randomUUID().toString()
        val extras = PersistableBundle().apply {
            putInt("widget", s.id)
            putString("operation", s.operation)
        }
        // 任务参数只含实例与操作标识，进程重启不会回放保存。
        val job = JobInfo.Builder(0x20000000 or s.id, ComponentName(ctx, EntryJob::class.java))
            .setExtras(extras).setMinimumLatency(0).setOverrideDeadline(1000).build()
        val scheduled = runCatching { ctx.getSystemService(JobScheduler::class.java).schedule(job) }.getOrNull()
        if (scheduled != JobScheduler.RESULT_SUCCESS) fail(s, "无法调度，请重试")
        s.notifyView()
    }

    private fun fail(s: EntrySession, message: String) {
        if (s.observer == null) sessions.remove(s.id)
        s.phase = if (s.entry == null) EntryPhase.FAILED else EntryPhase.READY
        s.error = message
        s.operation = ""
    }

    fun stop(ctx: Context, extras: PersistableBundle) = synchronized(WidgetState) {
        val s = sessions[extras.getInt("widget")] ?: return@synchronized
        if (s.operation != extras.getString("operation")) return@synchronized
        fail(s, if (s.entry == null) "读取中断，请重试" else "保存中断，请先核对时迹")
        WidgetState.command(ctx, "resize")
        s.notifyView()
    }

    fun run(ctx: Context, extras: PersistableBundle, active: () -> Boolean) {
        val id = extras.getInt("widget")
        val operation = extras.getString("operation")
        val s = synchronized(WidgetState) {
            val draft = sessions[id]
            if (draft == null || draft.operation != operation || !current(ctx, draft)) {
                WidgetState.command(ctx, "resize")
                return
            }
            draft
        }
        fun valid() = synchronized(WidgetState) {
            active() && s.operation == operation && current(ctx, s)
        }
        val save = s.phase == EntryPhase.SAVING
        try {
            val api = WidgetState.entryApi(ctx, ::valid)
            val payload = s.entry
            api.authorize(payload?.related?.type)
            if (save) {
                api.create(requireNotNull(payload))
                synchronized(WidgetState) {
                    if (!valid()) return
                    sessions.remove(id)
                    WidgetState.entrySaved(ctx)
                    s.notifyView()
                }
            } else {
                val next = api.get("/timeRecord/recommendNext?date=" + s.date) as JSONObject
                val categories = if (next.isNull("recommend")) JSONArray() else api.get("/timeTrackerCategory/list") as JSONArray
                val entry = recommendedEntry(s.date, next, categories)
                synchronized(WidgetState) {
                    if (!valid()) return
                    s.entry = entry
                    s.phase = if (entry == null) EntryPhase.FULL else EntryPhase.READY
                    s.operation = ""
                    s.notifyView()
                }
            }
        } catch (e: Exception) {
            synchronized(WidgetState) {
                if (!valid()) return
                if (e is Restricted || e is SignedOut) WidgetState.entryDenied(ctx, e)
                else {
                    fail(s, if (e is EntryError) e.message.orEmpty() else if (save) "保存失败，请核对后重试" else "读取失败，请重试")
                    s.notifyView()
                }
            }
        } finally {
            synchronized(WidgetState) {
                if (sessions[id] === s && s.operation == operation && !current(ctx, s)) {
                    sessions.remove(id)
                    s.notifyView()
                    WidgetState.command(ctx, "update")
                }
            }
        }
    }
}

class EntryJob : JobService() {
    // 同一账号各实例串行复查占用和写入，避免两个桌面卡片同时抢占一个空档。
    private val executor = Executors.newSingleThreadExecutor()
    private val active = ConcurrentHashMap<Int, JobParameters>()
    override fun onStartJob(params: JobParameters): Boolean {
        active[params.jobId] = params
        executor.execute {
            try { EntryBook.run(this, params.extras) { active[params.jobId] === params } }
            finally { if (active.remove(params.jobId, params)) jobFinished(params, false) }
        }
        return true
    }
    override fun onStopJob(params: JobParameters): Boolean {
        if (active.remove(params.jobId, params)) EntryBook.stop(this, params.extras)
        return false
    }
    override fun onDestroy() {
        for (params in active.values) onStopJob(params)
        executor.shutdownNow()
        super.onDestroy()
    }
}

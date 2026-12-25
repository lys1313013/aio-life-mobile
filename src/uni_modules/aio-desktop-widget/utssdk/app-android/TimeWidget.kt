package uts.sdk.modules.aioDesktopWidget

import android.app.PendingIntent
import android.app.job.JobParameters
import android.app.job.JobService
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.util.concurrent.Executors

class TimeWidget : AppWidgetProvider() {
    // 小米桌面可能从系统以外的 UID 发通知，不信任广播里的 ID、跳转或配置。
    override fun onReceive(context: Context, intent: Intent) {
        val manager = AppWidgetManager.getInstance(context)
        val ids = manager.getAppWidgetIds(ComponentName(context, TimeWidget::class.java))
        if (ids.isEmpty()) {
            if (intent.action == AppWidgetManager.ACTION_APPWIDGET_DISABLED) WidgetState.command(context, "disable")
            return
        }
        when (intent.action) {
            "miui.appwidget.action.APPWIDGET_UPDATE" -> WidgetState.command(context, "exposure")
            Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED, Intent.ACTION_DATE_CHANGED ->
                WidgetState.command(context, "clock")
            Intent.ACTION_MY_PACKAGE_REPLACED, AppWidgetManager.ACTION_APPWIDGET_UPDATE,
            AppWidgetManager.ACTION_APPWIDGET_RESTORED -> WidgetState.command(context, "update")
            AppWidgetManager.ACTION_APPWIDGET_OPTIONS_CHANGED -> {
                for (id in ids) {
                    val options = manager.getAppWidgetOptions(id)
                    if (options.getBoolean("miuiIdChanged") && !options.getBoolean("miuiIdChangedComplete")) {
                        options.putBoolean("miuiIdChangedComplete", true)
                        manager.updateAppWidgetOptions(id, options)
                    }
                }
                WidgetState.command(context, "resize")
            }
        }
    }
}

class TimeJob : JobService() {
    private val worker = Executors.newSingleThreadExecutor()
    @Volatile private var running: JobParameters? = null
    override fun onStartJob(params: JobParameters): Boolean {
        if (params.jobId == WidgetState.EXPIRE) {
            WidgetState.command(this, "expire")
            return false
        }
        running = params
        worker.execute {
            try { WidgetState.fetch(this) { running === params } }
            finally { if (running === params) jobFinished(params, false) }
        }
        return true
    }
    override fun onStopJob(params: JobParameters): Boolean {
        if (running === params) running = null
        return false
    }
    override fun onDestroy() {
        running = null
        worker.shutdownNow()
        super.onDestroy()
    }
}

internal fun renderTime(ctx: Context, ids: IntArray, state: String, data: JSONObject?, generation: String) {
    val manager = AppWidgetManager.getInstance(ctx)
    // 云端与离线宿主包名不同，按合并后的应用资源查找。
    fun resource(name: String, type: String = "id") = ctx.resources.getIdentifier("aio_time_$name", type, ctx.packageName)
    if (state == "loading" && data == null) {
        manager.updateAppWidget(ids, RemoteViews(ctx.packageName, resource("loading", "layout")))
        return
    }
    val latest = data?.has("id") == true
    val action = when (state) {
        "error", "expired" -> "retry"
        "ready", "loading" -> "day"
        else -> "setup"
    }
    for (id in ids) {
        val views = RemoteViews(ctx.packageName, resource("widget", "layout"))
        fun text(name: String, label: String) = views.setTextViewText(resource(name), label)
        fun link(name: String, target: String, label: String) {
            val intent = Intent(ctx, WidgetEntry::class.java).setAction("aio.widget.$id." + target.substringBefore(':'))
                .putExtra("target", "$generation:$target")
            val pending = PendingIntent.getActivity(ctx, id, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            views.setOnClickPendingIntent(resource(name), pending)
            views.setContentDescription(resource(name), label)
        }
        val total = if (data == null) "" else duration(data.getInt("total"))
        text("total", total)
        link("day", if (data == null) action else "day", "今日时迹 $total")
        val add = data != null
        views.setViewVisibility(resource("add"), if (add) View.VISIBLE else View.GONE)
        if (add) {
            val gap = if (latest) duration(data!!.getInt("gap")) else ""
            text("gap", gap)
            link("add", "create", if (latest) "待记录 $gap，新增时迹" else "新增时迹")
        }
        val status = when (state) {
            "signedOut" -> "请登录后开启桌面展示"
            "locked" -> "时迹已锁定，进入应用查看"
            "disabled" -> "点击开启桌面展示"
            "expired" -> "尚未更新，点击刷新"
            "error" -> "更新失败，点击重试"
            "loading" -> "正在读取今日时迹"
            else -> "今天还没有记录"
        }
        val title = if (latest) data!!.getString("title").ifEmpty { data.getString("path") } else status
        val detail = if (latest) data!!.getString("range") +
            (if (data.getString("title").isEmpty()) "" else "   " + data.getString("path")) else ""
        text("title", title)
        text("detail", detail)
        views.setViewVisibility(resource("detail"), if (latest) View.VISIBLE else View.GONE)
        val color = data?.optString("color").orEmpty()
        if (latest && color.matches(Regex("#[0-9a-fA-F]{6}")))
            views.setInt(resource("mark"), "setBackgroundColor", Color.parseColor(color))
        views.setViewVisibility(resource("mark"), if (latest) View.VISIBLE else View.GONE)
        link("recent", if (latest) "edit:" + data!!.getString("id") else action, if (latest) "编辑 $title $detail" else status)
        val updated = when {
            data == null -> ""
            state == "error" -> "重试 " + data.getString("time")
            else -> "截至 " + data.getString("time")
        }
        text("updated", updated)
        views.setViewVisibility(resource("updated"), if (data == null) View.GONE else View.VISIBLE)
        if (data != null) link("updated", "retry", "$updated，刷新时迹")
        manager.updateAppWidget(id, views)
    }
}

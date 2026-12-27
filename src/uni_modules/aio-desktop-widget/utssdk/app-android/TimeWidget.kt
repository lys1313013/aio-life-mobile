package uts.sdk.modules.aioDesktopWidget

import android.app.ActivityOptions
import android.app.PendingIntent
import android.app.job.JobParameters
import android.app.job.JobService
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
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
            if (intent.action == AppWidgetManager.ACTION_APPWIDGET_DISABLED ||
                intent.action == AppWidgetManager.ACTION_APPWIDGET_DELETED) WidgetState.command(context, "disable")
            return
        }
        when (intent.action) {
            AppWidgetManager.ACTION_APPWIDGET_DELETED -> WidgetState.command(context, "resize")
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

// 小米桌面强制给 Activity 点击附加从卡片到全屏的模糊动画，忽略 NO_ANIMATION。
// 只在该桌面通过私有接收器同步响应点击，其他桌面仍使用直接启动的 PendingIntent。
private fun editorClick(ctx: Context, id: Int, owner: String): PendingIntent {
    val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).resolveActivity(ctx.packageManager)
    val miui = home?.packageName == "com.miui.home"
    val intent = Intent(ctx, if (miui) EntryAction::class.java else TimeEntryActivity::class.java)
        .putExtra("widget", id).putExtra("owner", owner)
    if (miui) return PendingIntent.getBroadcast(ctx, id, intent, immutableFlags)
    return PendingIntent.getActivity(ctx, id, intent.addFlags(Intent.FLAG_ACTIVITY_NO_ANIMATION), immutableFlags)
}

class EntryAction : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val editor = Intent(context, TimeEntryActivity::class.java).putExtras(intent)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION)
        context.startActivity(editor, ActivityOptions.makeCustomAnimation(context, 0, 0).toBundle())
    }
}

// 手动刷新只调度组件任务，不打开主应用或打断桌面操作。
class WidgetRefresh : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        WidgetState.command(context, "retry", intent.getStringExtra("generation").orEmpty())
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
    fun res(name: String) = ctx.widgetResource(name)
    if (state == "loading" && data == null) {
        manager.updateAppWidget(ids, RemoteViews(ctx.packageName, ctx.widgetResource("loading", "layout")))
        return
    }
    val chart = data?.let { timeChart(ctx, it) }
    val rows = data?.getJSONArray("rows")
    val count = rows?.length() ?: 0
    val action = when (state) {
        "error", "expired" -> "retry"
        "ready", "loading" -> "day"
        else -> "setup"
    }
    for (id in ids) {
        val views = RemoteViews(ctx.packageName, ctx.widgetResource("widget", "layout"))
        fun show(name: String, visible: Boolean) = views.setViewVisibility(res(name), if (visible) View.VISIBLE else View.GONE)
        fun link(name: String, target: String, label: String) {
            val pending = when (target) {
                "open" -> editorClick(ctx, id, generation)
                "retry" -> PendingIntent.getBroadcast(ctx, id,
                    Intent(ctx, WidgetRefresh::class.java).putExtra("generation", generation), immutableFlags)
                else -> entryIntent(ctx, id, generation, target)
            }
            views.setOnClickPendingIntent(res(name), pending)
            views.setContentDescription(res(name), label)
        }
        val total = if (data == null) "" else duration(data.getInt("total"))
        val icon = data?.optString("menuIcon")?.ifBlank { null } ?: "mdi:history"
        val color = widgetInk(data?.optString("menuColor").orEmpty(), ctx.widgetColor("accentColor"))
        views.setImageViewBitmap(res("icon"), TimeIcons.get(ctx, icon, color, 16))
        link("day", if (data == null) action else "day", "今日时迹 $total")
        show("body", data != null)
        show("title", data == null)
        show("add", data != null)
        views.removeAllViews(res("recent"))
        show("recent", count in 1..2)
        show("list", count > 2)
        show("empty", count == 0)
        if (data == null) {
            views.setTextViewText(res("updated"), "")
            views.setTextViewText(res("gap"), "")
            views.setImageViewBitmap(res("chart"), null)
            val status = when (state) {
                "signedOut" -> "请登录后开启桌面展示"
                "locked" -> "时迹已锁定，进入应用查看"
                "expired" -> "尚未更新，点击刷新"
                "error" -> "更新失败，点击重试"
                else -> "点击开启桌面展示"
            }
            views.setTextViewText(res("title"), status)
            link("title", action, status)
        } else {
            val gap = if (count > 0) duration(data.getInt("gap")) else ""
            views.setTextViewText(res("gap"), if (count > 0) "$gap  ＋" else "＋")
            link("add", "open", if (count > 0) "待记录 $gap，桌面弹窗录入" else "桌面弹窗录入")
            // 顶部空白处保留手动刷新，更新完成后清除状态文字。
            val refreshStatus = when (state) {
                "loading" -> "刷新中"
                "error" -> "点击重试"
                else -> ""
            }
            views.setTextViewText(res("updated"), refreshStatus)
            link("updated", "retry", refreshStatus.ifEmpty { "刷新时迹" })
            views.setImageViewBitmap(res("chart"), chart)
            link("chart", "day", "今日已记录 $total，查看时迹")
            if (count > 2) bindRows(ctx, views, id, generation, rows!!)
            else for (i in 0 until count) {
                val record = rows!!.getJSONObject(i)
                val row = timeRow(ctx, record)
                row.setOnClickPendingIntent(res("record"), entryIntent(ctx, id, generation,
                    "edit:" + record.getString("id"), i))
                views.addView(res("recent"), row)
            }
        }
        manager.updateAppWidget(id, views)
        if (count > 2 && android.os.Build.VERSION.SDK_INT < 31)
            manager.notifyAppWidgetViewDataChanged(id, res("list"))
    }
}

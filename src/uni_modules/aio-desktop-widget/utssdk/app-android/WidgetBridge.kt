package uts.sdk.modules.aioDesktopWidget

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock

// 点击只由私有 Activity 写入一次，启动参数不接受任意 URL、明文标题或凭据。
class WidgetEntry : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        if (state == null) {
            val target = intent.getStringExtra("target").orEmpty()
            val action = if (target.endsWith(":row"))
                target.substringBefore(':') + ":edit:" + intent.getStringExtra("recordId").orEmpty() else target
            WidgetBridge.pending = SystemClock.elapsedRealtime() to action
            // 使用桌面启动语义恢复已有任务栈，避免 CLEAR_TOP 丢弃多 Activity 页面的草稿。
            packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it) }
        }
        finish()
    }
}

object WidgetBridge {
    @Volatile internal var pending: Pair<Long, String>? = null

    @JvmStatic fun invoke(context: Context, method: String, value: String, base: String): String {
        try {
            val manager = AppWidgetManager.getInstance(context)
            val component = ComponentName(context, TimeWidget::class.java)
            if (method == "pin") {
                if (Build.VERSION.SDK_INT >= 26 && manager.isRequestPinAppWidgetSupported &&
                    manager.requestPinAppWidget(component, null, null)) return "requested"
                return "manual"
            }
            var arg = value
            if (method == "take") {
                val action = pending ?: return ""
                pending = null
                if (SystemClock.elapsedRealtime() - action.first !in 0..30000) return ""
                arg = action.second
            }
            // 没有桌面实例时登录也不启动组件进程。最后一个实例移除时由 TimeWidget 清理授权。
            if (manager.getAppWidgetIds(component).isEmpty()) return "absent"
            val uri = Uri.parse("content://${context.packageName}.timewidget")
            // 组件进程启动超时或退出时，不让系统因稳定的 Provider 依赖一并结束主进程。
            val client = context.contentResolver.acquireUnstableContentProviderClient(uri) ?: return "error"
            try {
                return client.call(method, arg, Bundle().apply { putString("base", base) })
                    ?.getString("result") ?: "error"
            } finally {
                @Suppress("DEPRECATION")
                if (Build.VERSION.SDK_INT >= 24) client.close() else client.release()
            }
        } catch (_: Exception) {
            return "error"
        }
    }
}

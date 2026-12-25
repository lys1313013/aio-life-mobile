package top.aiolife.mobile.localtest

import android.app.ActivityManager
import android.app.Application
import android.os.Build
import android.os.Process
import io.dcloud.uniappxv.UniApplication

// Vapor 的 UniApplication.onCreate 会启动 HostEngine。桌面刷新只需要 Android 框架。
class WidgetApplication : UniApplication() {
    override fun onCreate() {
        val process = if (Build.VERSION.SDK_INT >= 28) Application.getProcessName()
            else getSystemService(ActivityManager::class.java).runningAppProcesses
                ?.firstOrNull { it.pid == Process.myPid() }?.processName
        if (process != "$packageName:widgetProvider") super.onCreate()
    }
}

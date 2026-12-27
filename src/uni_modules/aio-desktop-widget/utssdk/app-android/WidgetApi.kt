package uts.sdk.modules.aioDesktopWidget

import java.io.IOException
import java.net.SocketTimeoutException
import java.net.URL
import javax.net.ssl.HttpsURLConnection
import android.os.SystemClock
import org.json.JSONArray
import org.json.JSONObject

internal class WidgetApi(private val base: String, private val token: String, private val current: () -> Boolean) {
    private val deadline = SystemClock.elapsedRealtime() + 60000

    fun authorize(relatedType: Int? = null): JSONObject? {
        val locks = get("/auth/secondary-lock/menus") as JSONArray
        // 时迹从移动端底栏进入，菜单叶子可仅在 Web 树中。两端的锁和父级锁都要检查。
        val trees = if (locks.length() == 0) emptyList() else listOf(
            get("/menu/all?client=mobile") as JSONArray,
            get("/menu/all?client=web") as JSONArray,
        )
        val visuals = get("/menu/visuals?client=mobile") as JSONObject
        val bindings = if (visuals.has("bindingRequiredPaths")) visuals.getJSONArray("bindingRequiredPaths") else JSONArray()
        verifyAccess(locks, trees, bindings, relatedType)
        return visuals.optJSONObject("cards")?.optJSONObject("section.time")
    }

    fun get(path: String): Any = request(path, null)

    fun create(entry: TimeEntry): String {
        // 和 App 编辑器一样，在写入前重新读取当天占用。POST 无论失败原因都不自动重发。
        val rows = get("/timeRecord/query?date=" + entry.date) as JSONArray
        val payload = entry.payload(occupied(rows, entry.date))
        val id = request("/timeRecord", payload.toString().toByteArray(Charsets.UTF_8))
        if (id !is String || id.isBlank()) throw EntryError("请先核对保存结果")
        return id
    }

    private fun request(path: String, body: ByteArray?): Any {
        var retries = 0
        while (true) {
            check(current())
            val remaining = deadline - SystemClock.elapsedRealtime()
            if (remaining <= 0) throw SocketTimeoutException()
            val request = URL(base + path).openConnection() as HttpsURLConnection
            try {
                request.instanceFollowRedirects = false
                request.useCaches = false
                request.connectTimeout = minOf(remaining.toInt(), 10000)
                request.readTimeout = request.connectTimeout
                request.setRequestProperty("Authorization", "Bearer $token")
                if (body != null) {
                    request.requestMethod = "POST"
                    request.doOutput = true
                    request.setFixedLengthStreamingMode(body.size)
                    request.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                    request.outputStream.use { out ->
                        check(current())
                        out.write(body)
                    }
                }
                when (request.responseCode) {
                    401 -> throw SignedOut()
                    403 -> throw Restricted()
                    in 500..599 -> throw IOException()
                    in 200..299, in 400..499 -> {
                        val success = request.responseCode in 200..299
                        val stream = if (success) request.inputStream else request.errorStream ?: error("请求失败")
                        val result = JSONObject(stream.bufferedReader().use { it.readText() })
                        when (result.get("code") as Int) {
                            0 -> { check(success); return result.get("data") }
                            2001 -> throw Restricted()
                            else -> throw EntryError((result.opt("message") as? String)?.takeIf { it.isNotBlank() }
                                ?: "请求失败，请重试")
                        }
                    }
                    else -> error("请求失败")
                }
            } catch (e: IOException) {
                if (body != null) throw EntryError("保存结果未知，请先核对时迹")
                val delay = 1000L shl retries
                if (e is SocketTimeoutException || retries >= 5 ||
                    SystemClock.elapsedRealtime() + delay >= deadline || !current()) throw e
                retries++
            } finally {
                request.disconnect()
            }
            Thread.sleep(1000L shl (retries - 1))
        }
    }
}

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

    fun authorize() {
        val locks = get("/auth/secondary-lock/menus") as JSONArray
        val tree = if (locks.length() > 0) get("/menu/all?client=mobile") as JSONArray else null
        val visuals = get("/menu/visuals?client=mobile") as JSONObject
        val bindings = if (visuals.has("bindingRequiredPaths")) visuals.getJSONArray("bindingRequiredPaths") else JSONArray()
        verifyAccess(locks, tree, bindings)
    }

    fun get(path: String): Any {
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
                when (request.responseCode) {
                    401 -> throw SignedOut()
                    403 -> throw Restricted()
                    in 500..599 -> throw IOException()
                    in 200..299 -> {
                        val body = JSONObject(request.inputStream.bufferedReader().use { it.readText() })
                        when (body.get("code") as Int) {
                            0 -> return body.get("data")
                            2001 -> throw Restricted()
                            else -> error("业务请求失败")
                        }
                    }
                    else -> error("请求失败")
                }
            } catch (e: IOException) {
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

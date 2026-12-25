package uts.sdk.modules.aioDesktopWidget

import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar
import java.util.Locale

internal fun dayKey(now: Calendar) = String.format(Locale.ROOT, "%tF", now)
internal fun clock(minute: Int) = String.format(Locale.ROOT, "%02d:%02d", minute / 60, minute % 60)
internal fun minute(now: Calendar) = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE)
internal fun duration(value: Int) = when {
    value < 60 -> "${value}m"
    value % 60 == 0 -> "${value / 60}h"
    else -> "${value / 60}h${value % 60}m"
}

internal class Restricted : Exception()
internal class SignedOut : Exception()
private fun JSONObject.id(key: String) = (get(key) as String).also { require(it.isNotBlank()) }
private val timePaths = setOf("/time/time-tracker", "/time/timeTracker")

// 对齐后端 SecondaryLockPolicy，包含日记录、关联运动和分类接口的来源菜单。
private val sourcePaths = timePaths + setOf("/time/dashboard", "/record/exercise", "/time/my-categories")

// 只认可配置本身。绝不读取前台二级解锁剩余时间。
internal fun verifyAccess(locks: JSONArray, tree: JSONArray?, bindings: JSONArray) {
    val ids = (0 until locks.length()).map { (locks.get(it) as String).also { id -> require(id.isNotBlank()) } }.toSet()
    for (i in 0 until bindings.length()) if (bindings.get(i) as String in sourcePaths) throw Restricted()
    if (ids.isEmpty()) return
    var found = false
    fun visit(nodes: JSONArray, parentLocked: Boolean) {
        for (i in 0 until nodes.length()) {
            val node = nodes.getJSONObject(i)
            val locked = node.getJSONObject("meta").id("menuId") in ids || parentLocked
            val path = node.id("path")
            if (locked && path in sourcePaths) throw Restricted()
            if (path in timePaths) found = true
            if (!node.isNull("children")) visit(node.getJSONArray("children"), locked)
        }
    }
    visit(requireNotNull(tree), false)
    if (!found) throw Restricted()
}

internal fun summarize(day: String, now: Calendar, records: JSONArray, categories: JSONArray): JSONObject {
    require(day == dayKey(now))
    val elapsed = minute(now)
    val covered = BooleanArray(elapsed)
    var total = 0
    var latest: JSONObject? = null
    var start = -1
    val seen = mutableSetOf<String>()
    for (i in 0 until records.length()) {
        val row = records.getJSONObject(i)
        val first = row.get("startMinute") as Int
        val last = row.get("endMinute") as Int
        require(first in 0..1439 && last in first..1439 && row.get("date") == day)
        require(seen.add(row.id("id")))
        row.id("categoryId")
        total += last - first + 1
        for (m in first until minOf(last + 1, elapsed)) covered[m] = true
        if (first > start) { latest = row; start = first }
    }
    val snapshot = JSONObject().put("date", day).put("zone", now.timeZone.id)
        .put("at", now.timeInMillis).put("time", clock(elapsed)).put("total", total)
    val row = latest ?: return snapshot
    val byId = (0 until categories.length()).map { categories.getJSONObject(it) }.associateBy { it.id("id") }
    val path = mutableListOf<String>()
    var category: String? = row.id("categoryId")
    val visited = mutableSetOf<String>()
    while (category != null && visited.add(category)) {
        val item = byId[category] ?: break
        path.add(0, item.get("name") as String)
        category = if (item.isNull("parentId")) null else item.get("parentId") as String
    }
    val title = if (row.isNull("title")) "" else (row.get("title") as String).trim()
    return snapshot.put("id", row.id("id")).put("gap", covered.count { !it })
        .put("range", clock(start) + "–" + clock(row.get("endMinute") as Int))
        .put("path", path.joinToString(" / ").ifEmpty { "未分类" }).put("title", title)
        .put("color", byId[row.id("categoryId")]?.optString("color"))
}

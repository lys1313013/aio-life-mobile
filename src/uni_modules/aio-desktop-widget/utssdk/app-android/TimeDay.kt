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
private val sourcePaths = timePaths + setOf("/time/dashboard", "/record/exercise", "/profile/category-management")

// 只认可配置本身。绝不读取前台二级解锁剩余时间。
internal fun verifyAccess(locks: JSONArray, trees: List<JSONArray>, bindings: JSONArray, relatedType: Int? = null) {
    val checkedPaths = when (relatedType) {
        1 -> sourcePaths + setOf("/record/read", "/my-hub/read-record")
        2 -> sourcePaths + setOf("/record/movie", "/my-hub/movie")
        null -> sourcePaths
        else -> throw Restricted()
    }
    val ids = (0 until locks.length()).map { (locks.get(it) as String).also { id -> require(id.isNotBlank()) } }.toSet()
    for (i in 0 until bindings.length()) if (bindings.get(i) as String in checkedPaths) throw Restricted()
    if (ids.isEmpty()) return
    val unresolved = ids.toMutableSet()
    var found = false
    fun visit(nodes: JSONArray, parentLocked: Boolean) {
        for (i in 0 until nodes.length()) {
            val node = nodes.getJSONObject(i)
            val id = node.getJSONObject("meta").id("menuId")
            unresolved.remove(id)
            val locked = id in ids || parentLocked
            val path = node.id("path")
            if (locked && checkedPaths.any { it == path || it.startsWith("$path/") }) throw Restricted()
            if (path in timePaths) found = true
            if (!node.isNull("children")) visit(node.getJSONArray("children"), locked)
        }
    }
    for (tree in trees) visit(tree, false)
    if (!found || unresolved.isNotEmpty()) throw Restricted()
}

internal fun summarize(day: String, now: Calendar, records: JSONArray, categories: JSONArray): JSONObject {
    require(day == dayKey(now))
    val elapsed = minute(now)
    val covered = BooleanArray(elapsed)
    val byId = (0 until categories.length()).map { categories.getJSONObject(it) }.associateBy { it.id("id") }
    val sorted = (0 until records.length()).map { records.getJSONObject(it) }.sortedByDescending { it.get("startMinute") as Int }
    val seen = mutableSetOf<String>()
    val groups = linkedMapOf<String, JSONObject>()
    val rows = JSONArray()
    var total = 0
    for (row in sorted) {
        val first = row.get("startMinute") as Int
        val last = row.get("endMinute") as Int
        require(first in 0..1439 && last in first..1439 && row.get("date") == day)
        val id = row.id("id")
        require(seen.add(id))
        val count = last - first + 1
        total += count
        for (m in first until minOf(last + 1, elapsed)) covered[m] = true
        // 与 dashboard-format.timeSummary 一致，环图按上级汇总，时间轴和明细使用自身的颜色。
        val categoryId = if (row.isNull("categoryId")) "" else row.id("categoryId")
        val category = byId[categoryId]
        val parent = if (category == null || category.isNull("parentId")) null else byId[category.id("parentId")]
        val root = parent ?: category
        val group = groups.getOrPut(root?.id("id") ?: categoryId) {
            JSONObject().put("name", root?.optString("name") ?: "未分类")
                .put("color", root?.opt("color") as? String ?: "#94a3b8")
        }
        group.put("minutes", group.optInt("minutes") + count)
        val path = listOfNotNull(parent?.getString("name"), category?.getString("name") ?: "未分类").joinToString(" / ")
        rows.put(JSONObject().put("id", id).put("start", first).put("minutes", count)
            .put("color", category?.opt("color") as? String ?: "#94a3b8")
            .put("icon", category?.opt("icon") as? String ?: "lucide:tag").put("path", path))
    }
    val snapshot = JSONObject().put("date", day).put("zone", now.timeZone.id)
        .put("at", now.timeInMillis).put("total", total)
        .put("rows", rows).put("groups", JSONArray(groups.values.sortedByDescending { it.getInt("minutes") }))
    val latest = sorted.firstOrNull() ?: return snapshot
    val first = rows.getJSONObject(0)
    return snapshot.put("id", first.getString("id")).put("gap", covered.count { !it })
        .put("range", clock(first.getInt("start")) + "–" + clock(latest.getInt("endMinute")))
        .put("path", first.getString("path")).put("title", (latest.opt("title") as? String).orEmpty().trim())
}

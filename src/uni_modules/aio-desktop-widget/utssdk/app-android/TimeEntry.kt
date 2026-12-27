package uts.sdk.modules.aioDesktopWidget

import org.json.JSONArray
import org.json.JSONObject

internal class EntryError(message: String) : Exception(message)
internal data class EntryCategory(
    val id: String, val name: String, val path: String, val icon: String, val color: String, val parentId: String?,
)
internal data class EntryRelated(val id: String, val title: String, val type: Int)
internal data class EntryExercise(val id: String, val label: String, val count: Int)
internal data class Minutes(val start: Int, val end: Int) {
    init { require(start in 0..1439 && end in start..1439) }
    val length get() = end - start + 1
    fun overlaps(other: Minutes) = start <= other.end && other.start <= end
}

private fun JSONObject.minutes() = Minutes(get("startMinute") as Int, get("endMinute") as Int)

internal fun occupied(rows: JSONArray, date: String): List<Minutes> =
    (0 until rows.length()).map {
        val row = rows.getJSONObject(it)
        require(row.isNull("date") || row.get("date") == date)
        row.minutes()
    }

// /list 只返回当前可用分类，保留完整路径，推荐和最近分类排在最前。
internal fun entryCategories(items: JSONArray, preferred: List<String>): List<EntryCategory> {
    val byId = linkedMapOf<String, JSONObject>()
    for (i in 0 until items.length()) {
        val row = items.getJSONObject(i)
        val id = row.get("id") as String
        require(id.isNotBlank() && !byId.containsKey(id))
        if (row.opt("isEnabled") != 0 && row.opt("isHidden") != true) byId[id] = row
    }
    return (preferred + byId.keys).distinct().mapNotNull { id ->
        val item = byId[id] ?: return@mapNotNull null
        val path = mutableListOf<String>()
        val visited = mutableSetOf<String>()
        var key: String? = id
        while (key != null) {
            if (!visited.add(key)) return@mapNotNull null
            val parent = byId[key] ?: return@mapNotNull null
            path.add(0, parent.get("name") as String)
            key = if (parent.isNull("parentId")) null else parent.get("parentId") as String
        }
        EntryCategory(id, item.get("name") as String, path.joinToString(" / "),
            item.opt("icon") as? String ?: "ant-design:appstore-outlined", item.opt("color") as? String ?: "#8b8f99",
            item.opt("parentId") as? String)
    }
}

// 顶级分类直接展示，子分类按父 ID 分组。搜索保留完整路径和原有推荐顺序。
internal fun categorySections(items: List<EntryCategory>, search: String): Map<String?, List<EntryCategory>> {
    val query = search.trim()
    return items.filter { it.path.contains(query, ignoreCase = true) }.groupBy { it.parentId }
}

internal data class TimeEntry(
    val date: String, val time: Minutes, val busy: List<Minutes>, val categories: List<EntryCategory>,
    val category: EntryCategory? = null, val title: String = "", val description: String = "",
    val related: EntryRelated? = null, val exercises: List<EntryExercise> = emptyList(),
) {
    val relationType get() = when {
        category?.path?.contains("阅读") == true -> 1
        category?.path?.contains("观影") == true -> 2
        else -> null
    }
    val sport get() = category?.path?.split(" / ")?.contains("运动") == true

    fun validate(taken: List<Minutes> = busy) {
        if (category == null || category !in categories) throw EntryError("请选择分类")
        if (taken.any { it.overlaps(time) }) throw EntryError("时段已占用，请调整时间")
        if (title.length > 50) throw EntryError("标题最多 50 字")
        if (description.length > 200) throw EntryError("描述最多 200 字")
        if (related != null && (related.type != relationType || related.id.isBlank()))
            throw EntryError("请重新选择关联记录")
        if (exercises.any { it.count < 0 || it.id.isBlank() }) throw EntryError("运动数量无效")
    }

    fun payload(taken: List<Minutes>): JSONObject {
        validate(taken)
        val body = JSONObject().put("date", date).put("categoryId", category!!.id)
            .put("startMinute", time.start).put("endMinute", time.end)
            .put("title", title.trim()).put("description", description)
        if (related != null) body.put("relateType", related.type).put("relateId", related.id)
        if (exercises.isNotEmpty()) {
            val rows = JSONArray()
            for (set in exercises) rows.put(JSONObject().put("exerciseTypeId", set.id).put("exerciseCount", set.count))
            body.put("exercises", rows)
        }
        return body
    }

    fun changeTime(start: Boolean, value: Int): TimeEntry {
        if (start && busy.any { value in it.start..it.end }) throw EntryError("开始时间已占用")
        if (!start && value < time.start) throw EntryError("结束时间不能早于开始时间")
        val chosen = if (!start) Minutes(time.start, value) else {
            val last = busy.filter { it.start > value }.minOfOrNull { it.start - 1 } ?: 1439
            val keep = value <= time.end && time.end <= last
            Minutes(value, if (keep) time.end else minOf(last, value + time.length - 1))
        }
        if (busy.any { it.overlaps(chosen) }) throw EntryError("时段已占用，请调整时间")
        return copy(time = chosen)
    }
}

internal fun recommendedEntry(date: String, result: JSONObject, items: JSONArray): TimeEntry? {
    val rows = result.getJSONArray("records")
    val taken = occupied(rows, date)
    if (result.isNull("recommend")) {
        if ((0..1439).all { m -> taken.any { m in it.start..it.end } }) return null
        throw EntryError("没有可用推荐，请重试")
    }
    val next = result.getJSONObject("recommend")
    require(next.isNull("date") || next.get("date") == date)
    val span = next.minutes()
    require(taken.none { it.overlaps(span) })
    val recommendedId = if (next.isNull("categoryId")) "" else next.get("categoryId") as String
    val recent = (0 until rows.length()).map { rows.getJSONObject(it) }
        .sortedByDescending { it.get("startMinute") as Int }.mapNotNull { it.opt("categoryId") as? String }
    val choices = entryCategories(items, listOf(recommendedId) + recent)
    if (choices.isEmpty()) throw EntryError("暂无可用分类")
    return TimeEntry(date, span, taken, choices, category = choices.find { it.id == recommendedId })
}

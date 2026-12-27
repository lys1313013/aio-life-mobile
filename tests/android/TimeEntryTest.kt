package uts.sdk.modules.aioDesktopWidget

import org.json.JSONArray
import org.json.JSONObject

fun main() {
    val date = "2026-12-26"
    val longId = "9223372036854775807"
    val categories = JSONArray("""[
        {"id":"b","name":"休息","isEnabled":1},
        {"id":"a","name":"学习","isEnabled":1},
        {"id":"9223372036854775807","name":"阅读","parentId":"a","isEnabled":1},
        {"id":"off","name":"停用","isEnabled":0},
        {"id":"missing","name":"无效","parentId":"off"},
        {"id":"h","name":"隐藏","isHidden":true},
        {"id":"loop","name":"循环","parentId":"loop"}
    ]""")
    val rec = JSONObject("""{"recommend":{"startMinute":10,"endMinute":19,"categoryId":"9223372036854775807"},
        "records":[{"startMinute":0,"endMinute":9,"categoryId":"b"},{"startMinute":30,"endMinute":39}]}""")
    fun reject(block: () -> Unit) = check(runCatching { block() }.isFailure)
    val entry = checkNotNull(recommendedEntry(date,rec,categories))
    check(entry.categories.map { it.id } == listOf(longId,"b","a"))
    check(entry.category?.path == "学习 / 阅读")
    val tree = entryCategories(JSONArray("""[
        {"id":"learn","name":"学习"},
        {"id":"work","name":"工作"},
        {"id":"$longId","name":"阅读","parentId":"learn"},
        {"id":"other","name":"阅读","parentId":"work"},
        {"id":"leaf","name":"PDF","parentId":"other"}
    ]"""), listOf("other",longId,"work"))
    val groups = categorySections(tree, "")
    check(groups.keys.toList() == listOf("work","learn",null,"other"))
    check(groups[null]?.map { it.id } == listOf("work","learn"))
    check(categorySections(tree, " 阅读 ")["learn"]?.single()?.id == longId)
    check(categorySections(tree, "工作 / 阅读").values.flatten().map { it.id } == listOf("other","leaf"))
    check(categorySections(tree, "pdf")["other"]?.single()?.path == "工作 / 阅读 / PDF")
    check(categorySections(tree, "不存在").isEmpty())
    check(entry.time.length == 10)
    val oneMinute = entry.changeTime(false,10)
    val json = oneMinute.payload(oneMinute.busy)
    check(json.get("categoryId") == longId && json.get("date") == date)
    check(json.get("startMinute") == 10 && json.get("endMinute") == 10)
    check(!json.has("id") && !json.has("durationMinutes") && !json.has("exercises") && !json.has("relateId"))
    check(oneMinute.time.length == 1)
    check(oneMinute.changeTime(false,19) == entry)
    check(oneMinute.changeTime(false,24).time == Minutes(10,24))
    reject { oneMinute.changeTime(false,39) }
    reject { oneMinute.payload(listOf(Minutes(10,10))) }
    reject { entry.payload(listOf(Minutes(19,22))) }
    reject { entry.payload(listOf(Minutes(8,10))) }
    reject { entry.changeTime(true,9) }
    reject { entry.changeTime(false,30) }
    reject { entry.changeTime(false,9) }
    check(entry.changeTime(true,14).time == Minutes(14,19))
    check(entry.changeTime(true,24).time == Minutes(24,29))
    check(entry.changeTime(true,1439).time == Minutes(1439,1439))
    reject { entry.changeTime(true,1439).changeTime(false,1440) }
    val midnight = entry.copy(busy = emptyList()).changeTime(true, 0)
    check(midnight.changeTime(false,0).time.length == 1)
    check(midnight.changeTime(false,1439).time.length == 1440)
    check(midnight.changeTime(true,59).changeTime(false,60).time.length == 2)
    val detail = entry.copy(title = "  测试标题 ", description = "测试内容", related = EntryRelated(longId,"示例",1))
    val payload = detail.payload(detail.busy)
    check(payload.getString("title") == "测试标题" && payload.getString("description") == "测试内容")
    check(payload.get("relateType") == 1 && payload.get("relateId") == longId)
    reject { detail.copy(related = EntryRelated("x","示例",2)).validate() }
    reject { detail.copy(title = "长".repeat(51)).validate() }
    reject { detail.copy(description = "长".repeat(201)).validate() }
    reject { entry.copy(category = null).validate() }
    val sport = entry.copy(exercises = listOf(EntryExercise(longId, "模拟", 0))).payload(emptyList())
    check(sport.getJSONArray("exercises").getJSONObject(0).get("exerciseTypeId") == longId)
    check(sport.getJSONArray("exercises").getJSONObject(0).get("exerciseCount") == 0)
    reject { entry.copy(exercises = listOf(EntryExercise(longId,"模拟",-1))).validate() }
    check(recommendedEntry(date, JSONObject("""{"records":[{"startMinute":0,"endMinute":1439}]}"""), categories) == null)
    reject { recommendedEntry(date, JSONObject("""{"records":[]}"""), categories) }
    reject { recommendedEntry(date, rec, JSONArray()) }
    reject { recommendedEntry(date, rec.put("recommend",JSONObject("""{"date":"2026-12-25","startMinute":10,"endMinute":10}""")),categories) }
    reject { occupied(JSONArray("""[{"startMinute":"1","endMinute":1}]"""),date) }
    reject { occupied(JSONArray("""[{"startMinute":0,"endMinute":1440}]"""),date) }
    reject { verifyAccess(JSONArray(),emptyList(),JSONArray().put("/record/read"),1) }
    verifyAccess(JSONArray(),emptyList(),JSONArray().put("/record/read"),2)
    println("起止时间、空档、分类、跨日、关联、运动和保存载荷验证通过")
}

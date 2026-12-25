package uts.sdk.modules.aioDesktopWidget

import java.util.Calendar
import java.util.TimeZone
import org.json.JSONArray
import org.json.JSONObject

// JVM 使用 org.json，所有输入均为模拟数据。
fun main() {
    val now = Calendar.getInstance(TimeZone.getTimeZone("Asia/Shanghai")).apply {
        set(2026, 11, 25, 13, 0, 0)
    }
    val day = "2026-12-25"
    val categories = JSONArray("""[{"id":"p","name":"学习"},{"id":"c","name":"阅读","parentId":"p"}]""")
    fun row(id: String, start: Int, end: Int) = JSONObject().put("date", day).put("id", id)
        .put("startMinute", start).put("endMinute", end).put("categoryId", "c").put("title", "技术书籍")
    fun summary(vararg rows: JSONObject) = summarize(day, now, JSONArray(rows.toList()), categories)
    fun reject(block: () -> Unit) = check(runCatching { block() }.isFailure)
    val empty = summary()
    check(empty.getInt("total") == 0 && !empty.has("gap") && !empty.has("id"))
    val id = "9223372036854775807"
    val lunch = row(id, 720, 750)
    val single = summary(lunch)
    check(single.getInt("gap") == 749 && single.getInt("total") == 31 && single.get("id") == id)
    check(single.getString("path") == "学习 / 阅读" && single.getString("range") == "12:00–12:30")
    val evening = row("late", 1390, 1413)
    val many = summary(evening, lunch, *(0..150).map { row("item-$it", it, it) }.toTypedArray())
    check(many.getInt("total") == 24 + 31 + 151 && many.get("id") == "late")
    check(many.getInt("gap") == 749 - 151 && duration(749) == "12h29m")
    check(summary(lunch, row("overlap", 750, 840)).getInt("gap") == 720)
    check(summary(row("full", 0, 1439)).getInt("gap") == 0)
    check(summary(row("full", 0, 1439)).getInt("total") == 1440)
    reject { summary(row("wrong", 1, 0)) }
    reject { summary(row("wrong", 0, 1440)) }
    reject { summary(row("wrong", 0, 0).put("startMinute", "0")) }
    reject { summary(row("wrong", 0, 0).put("id", 1)) }
    reject { summary(row("wrong", 0, 0).put("date", "2026-12-24")) }
    reject { summary(lunch, lunch) }
    now.add(Calendar.DAY_OF_MONTH, 1)
    reject { summary(lunch) }
    val tree = JSONArray("""[{"path":"/time","meta":{"menuId":"parent"},"children":[{"path":"/time/time-tracker","meta":{"menuId":"leaf"}}]}]""")
    fun verify(id: String) = verifyAccess(JSONArray().put(id), tree, JSONArray())
    verify("other")
    verifyAccess(JSONArray(), null, JSONArray())
    reject { verify("parent") }
    reject { verify("leaf") }
    for (path in listOf("/record/exercise", "/time/dashboard", "/time/my-categories")) {
        val related = JSONArray(tree.toString()).put(JSONObject().put("path", path).put("meta", JSONObject().put("menuId", "source")))
        reject { verifyAccess(JSONArray().put("source"), related, JSONArray()) }
    }
    reject { verifyAccess(JSONArray().put(1), tree, JSONArray()) }
    reject { verifyAccess(JSONArray().put("unknown"), JSONArray(), JSONArray()) }
    reject { verifyAccess(JSONArray(), null, JSONArray().put("/time/time-tracker")) }
    println("单日汇总、闭区间、重叠、跨日、字符串 ID、菜单锁、账号绑定检查通过")
}

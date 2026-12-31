package uts.sdk.modules.aioDesktopWidget

import android.app.AlertDialog
import android.content.DialogInterface
import android.net.Uri
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.View
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.GridView
import android.widget.ListView
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject

internal fun TimeEntryActivity.chooseLocal(title: String, labels: List<String>, select: (Int) -> Unit) {
    val input = field("搜索", 100)
    val results = GridView(this).apply {
        numColumns = 2
        horizontalSpacing = size("inline")
        verticalSpacing = size("inline")
        isVerticalScrollBarEnabled = false
        selector = android.graphics.drawable.ColorDrawable(android.graphics.Color.TRANSPARENT)
    }
    val empty = text("未找到匹配项", "Caption")
    val box = column()
    box.setPadding(size("modal"), 0, size("modal"), 0)
    box.append(input)
    box.append(empty, "inline")
    box.append(results, "inline")
    val dialog = AlertDialog.Builder(this, dialogTheme).setTitle(title).setView(box)
        .setNegativeButton("取消", null).create()
    val adapter = object : ArrayAdapter<String>(dialog.context, android.R.layout.simple_list_item_1) {
        override fun getView(position: Int, reuse: View?, parent: ViewGroup): View {
            val cell = reuse as? TextView ?: text("", "Label").apply {
                minHeight = size("controlMin")
                val padding = size("inline")
                setPadding(padding, padding, padding, padding)
                background = panel("surfaceColor", true)
            }
            cell.text = getItem(position)
            return cell
        }
    }
    results.adapter = adapter
    results.emptyView = empty
    val visible = mutableListOf<Int>()
    fun update(query: String) {
        visible.clear()
        adapter.setNotifyOnChange(false)
        adapter.clear()
        labels.forEachIndexed { index, text ->
            if (text.contains(query.trim(), true)) {
                visible.add(index)
                adapter.add(text)
            }
        }
        adapter.notifyDataSetChanged()
    }
    update("")
    input.addTextChangedListener(object : TextWatcher {
        override fun afterTextChanged(s: Editable) = update(s.toString())
        override fun beforeTextChanged(s: CharSequence, start: Int, count: Int, after: Int) {}
        override fun onTextChanged(s: CharSequence, start: Int, before: Int, count: Int) {}
    })
    results.setOnItemClickListener { _, _, position, _ ->
        dialog.dismiss()
        if (current()) select(visible[position])
    }
    present(dialog)
}

private fun TimeEntryActivity.readOptions(type: Int?, load: (WidgetApi) -> Unit, failed: (String) -> Unit) {
    requests.execute {
        try {
            val api = WidgetState.entryApi(this) { current() && !Thread.currentThread().isInterrupted }
            api.authorize(type)
            load(api)
        } catch (e: Exception) {
            runOnUiThread {
                if (!current()) return@runOnUiThread
                when (e) {
                    is SignedOut -> WidgetState.entryDenied(this, e)
                    is Restricted -> failed("关联菜单已锁定，请在应用内处理")
                    is EntryError -> failed(e.message.orEmpty())
                    else -> failed("读取失败，请重试")
                }
            }
        }
    }
}

internal fun TimeEntryActivity.chooseWork(type: Int) {
    val input = field("搜索标题", 100)
    val box = column()
    box.setPadding(size("modal"), 0, size("modal"), 0)
    val list = ListView(this).apply { isVerticalScrollBarEnabled = false }
    val status = text("", "Caption")
    val toolbar = row()
    val dialog = AlertDialog.Builder(this, dialogTheme).setTitle(if (type == 1) "关联阅读" else "关联观影")
        .setView(box).setNegativeButton("取消", null).create()
    val adapter = ArrayAdapter<String>(dialog.context, android.R.layout.simple_list_item_1)
    list.adapter = adapter
    val choices = mutableListOf<EntryRelated>()
    var term = ""
    var page = 0
    var hasMore = false
    var loading = false
    lateinit var more: android.widget.TextView
    fun load(next: Int) {
        if (loading) return
        loading = true
        status.text = "读取中"
        more.visibility = View.INVISIBLE
        if (next == 1) {
            term = input.text.toString().trim()
            page = 0
            choices.clear()
            adapter.clear()
        }
        val path = if (type == 1) "/read-record/page?inProgressFirst=true&" else "/movie/page?"
        readOptions(type, { api ->
            val data = api.get(path + "page=$next&pageSize=24&title=" + Uri.encode(term)) as JSONObject
            val rows = data.getJSONArray("items")
            val total = if (data.isNull("total")) null else data.get("total") as Int
            val items = (0 until rows.length()).map {
                val row = rows.getJSONObject(it)
                EntryRelated(row.get("id") as String, row.get("title") as String, type)
            }
            runOnUiThread {
                if (!current() || !dialog.isShowing) return@runOnUiThread
                loading = false
                choices.addAll(items)
                adapter.addAll(items.map { it.title })
                page = next
                hasMore = items.isNotEmpty() && (total == null || choices.size < total)
                status.text = if (choices.isEmpty()) "未找到记录" else ""
            }
        }, { error ->
            loading = false
            hasMore = false
            status.text = error
            more.visibility = View.VISIBLE
        })
    }
    toolbar.part(input, 3f)
    toolbar.part(text("搜索", "Value") { load(1) })
    more = text("重试", "Value") { load(page + 1) }
    box.append(toolbar)
    val feedback = row()
    feedback.part(status, 3f)
    feedback.part(more)
    box.append(feedback, null)
    box.append(list, null)
    list.setOnItemClickListener { _, _, position, _ ->
        if (!current()) return@setOnItemClickListener
        draft = draft.copy(related = choices[position])
        dialog.dismiss()
        renderExtras()
    }
    list.setOnScrollListener(object : android.widget.AbsListView.OnScrollListener {
        override fun onScrollStateChanged(view: android.widget.AbsListView, state: Int) {}
        override fun onScroll(view: android.widget.AbsListView, first: Int, count: Int, total: Int) {
            if (!loading && hasMore && total > 0 && first + count >= total) load(page + 1)
        }
    })
    present(dialog)
    load(1)
}

private data class ExerciseOption(val id: String, val name: String, val path: String, val timed: Boolean)

internal fun TimeEntryActivity.chooseExercise() {
    val dialog = AlertDialog.Builder(this, dialogTheme).setMessage("正在读取运动类型")
        .setNegativeButton("取消", null).create()
    present(dialog)
    readOptions(null, { api ->
        val data = api.get("/exerciseRecord/types") as JSONArray
        val rows = (0 until data.length()).map { data.getJSONObject(it) }.filter { it.opt("isEnabled") != 0 }
        val roots = rows.filter { it.isNull("parentId") }.associateBy { it.get("id") as String }
        val options = rows.mapNotNull {
            val parent = roots[it.opt("parentId") as? String ?: return@mapNotNull null] ?: return@mapNotNull null
            val id = it.get("id") as String
            val name = it.getString("dictLabel")
            val timed = runCatching { JSONObject(it.getString("extraData")).optBoolean("measureInMinutes") }.getOrDefault(false)
            ExerciseOption(id, name, parent.getString("dictLabel") + " / " + name, timed)
        }
        runOnUiThread {
            if (!current() || !dialog.isShowing) return@runOnUiThread
            dialog.dismiss()
            if (options.isEmpty()) { report("暂无可用运动类型"); return@runOnUiThread }
            chooseLocal("运动类型", options.map { it.path }) { index ->
                val option = options[index]
                val count = if (option.timed) draft.time.length else draft.exercises.lastOrNull { it.id == option.id }?.count ?: -1
                exerciseCount(EntryExercise(option.id, option.name, count), -1)
            }
        }
    }, { error -> if (dialog.isShowing) { dialog.dismiss(); report(error) } })
}

internal fun TimeEntryActivity.exerciseCount(item: EntryExercise, index: Int) {
    val input = field("数量", 10)
    input.inputType = InputType.TYPE_CLASS_NUMBER
    if (item.count >= 0) input.setText(item.count.toString())
    val box = column()
    box.setPadding(size("modal"), 0, size("modal"), 0)
    box.append(input)
    val dialog = AlertDialog.Builder(this, dialogTheme).setTitle(item.label).setView(box)
        .setNegativeButton("取消", null).setPositiveButton("确定", null).create()
    present(dialog)
    dialog.getButton(DialogInterface.BUTTON_POSITIVE).setOnClickListener {
        val value = input.text.toString().toIntOrNull()
        if (value == null || value < 0) { input.error = "请填写有效数量"; return@setOnClickListener }
        val rows = draft.exercises.toMutableList()
        val next = item.copy(count = value)
        if (index < 0) rows.add(next) else rows[index] = next
        draft = draft.copy(exercises = rows)
        dialog.dismiss()
        renderExtras()
    }
}

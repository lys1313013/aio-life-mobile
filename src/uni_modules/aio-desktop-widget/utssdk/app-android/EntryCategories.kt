package uts.sdk.modules.aioDesktopWidget

import android.app.Dialog
import android.graphics.drawable.BitmapDrawable
import android.text.Editable
import android.text.TextUtils
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.Window
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.widget.BaseAdapter
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ListView

// 一行只包含同一父级下的分类。分组标题单独占行，搜索时仍可辨别重名分类。
private data class CategoryLine(val heading: String?, val items: List<EntryCategory>)

internal fun TimeEntryActivity.showCategoryPicker(select: (EntryCategory) -> Unit) {
    val dialog = Dialog(this, dialogTheme)
    dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
    dialog.setCanceledOnTouchOutside(true)
    dialog.window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
    val pad = size("modal")
    val gap = size("inline")
    val touch = size("controlMin")
    val cellHeight = touch + size("compactRowMin")
    val width = minOf(size("modalActionMin") * 6, resources.displayMetrics.widthPixels - 2 * pad)
    val columns = ((width - 2 * pad) / ((touch + 2 * gap) * resources.configuration.fontScale))
        .toInt().coerceIn(2, 4)
    val items = draft.categories
    val byId = items.associateBy { it.id }
    val selected = draft.category?.id
    val accent = color("accentColor")
    val secondary = color("secondaryTextColor")
    val title = row().apply {
        part(text("选择分类", "Heading").apply { gravity = Gravity.START or Gravity.CENTER_VERTICAL })
        addView(ImageView(this@showCategoryPicker).apply {
            contentDescription = "关闭分类选择"
            setImageBitmap(TimeIcons.get(context, "lucide:x", secondary, 20))
            scaleType = ImageView.ScaleType.CENTER
            isFocusable = true
            setOnClickListener { dialog.dismiss() }
        }, touch, touch)
    }
    val search = field("搜索分类", 100).apply {
        imeOptions = EditorInfo.IME_ACTION_SEARCH
        compoundDrawablePadding = gap
        setCompoundDrawablesWithIntrinsicBounds(
            BitmapDrawable(resources, TimeIcons.get(context, "lucide:search", secondary, 18)), null, null, null)
    }
    fun cell(item: EntryCategory) = column().apply {
        val chosen = selected == item.id
        gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
        minimumHeight = cellHeight
        val inset = size("detail")
        setPadding(inset, size("card"), inset, gap)
        isFocusable = true
        isSelected = chosen
        contentDescription = item.path
        if (chosen) background = panel("surfaceColor").apply {
            setColor((accent and 0xffffff) or 0x1a000000)
            setStroke(size("hairline"), accent)
        }
        addView(ImageView(context).apply {
            setImageBitmap(TimeIcons.get(context, item.icon, widgetInk(item.color), 24))
        }, WRAP_CONTENT, WRAP_CONTENT)
        append(text(item.name, "Option").apply {
            maxLines = 3
            ellipsize = TextUtils.TruncateAt.END
            if (chosen) setTextColor(accent)
        }, "inline")
        setOnClickListener {
            if (current()) select(item)
            dialog.dismiss()
        }
    }
    val lines = mutableListOf<CategoryLine>()
    val adapter = object : BaseAdapter() {
        override fun getCount() = lines.size
        override fun getItem(position: Int) = lines[position]
        override fun getItemId(position: Int) = position.toLong()
        override fun areAllItemsEnabled() = false
        override fun isEnabled(position: Int) = false
        override fun getView(position: Int, reuse: View?, parent: ViewGroup): View {
            val line = getItem(position)
            if (line.heading != null) return text(line.heading, "Caption").apply {
                gravity = Gravity.START or Gravity.CENTER_VERTICAL
                minHeight = size("compactRowMin")
            }
            return row().apply {
                gravity = Gravity.TOP
                line.items.forEach { part(cell(it)) }
                repeat(columns - line.items.size) { part(View(context)) }
            }
        }
    }
    val results = ListView(this).apply {
        divider = null
        isVerticalScrollBarEnabled = false
        itemsCanFocus = true
        this.adapter = adapter
    }
    val empty = text("未找到匹配的分类", "Caption").apply {
        accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
    }
    results.emptyView = empty
    fun update(query: String) {
        lines.clear()
        val sections = categorySections(items, query)
        for ((parentId, children) in sections) {
            val heading = byId[parentId]?.path ?: if (sections.size > 1) "一级分类" else null
            if (heading != null) lines.add(CategoryLine(heading, emptyList()))
            for (group in children.chunked(columns)) lines.add(CategoryLine(null, group))
        }
        adapter.notifyDataSetChanged()
        results.setSelection(0)
    }
    update("")
    search.addTextChangedListener(object : TextWatcher {
        override fun afterTextChanged(s: Editable) = update(s.toString())
        override fun beforeTextChanged(s: CharSequence, start: Int, count: Int, after: Int) {}
        override fun onTextChanged(s: CharSequence, start: Int, before: Int, count: Int) {}
    })
    // 按未筛选的内容预留列表高度，输入时搜索框不随结果条数跳动，键盘只收窄列表。
    val height = lines.sumOf { if (it.heading == null) cellHeight else size("compactRowMin") }
        .coerceAtMost(6 * cellHeight)
    dialog.setContentView(column().apply {
        isFocusableInTouchMode = true
        setPadding(pad, gap, pad, pad)
        append(title, null)
        append(search, "inline")
        for (child in listOf(results, empty)) {
            addView(child, LinearLayout.LayoutParams(MATCH_PARENT, height, 1f).apply { topMargin = gap })
        }
        requestFocus()
    })
    presentPicker(dialog, width)
}

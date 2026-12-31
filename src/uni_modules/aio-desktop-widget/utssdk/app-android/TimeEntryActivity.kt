package uts.sdk.modules.aioDesktopWidget

import android.app.Activity
import android.app.Dialog
import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.text.InputFilter
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.Window
import android.view.WindowInsets
import android.view.WindowManager
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.NumberPicker
import android.widget.ScrollView
import android.widget.TextView
import android.widget.TimePicker
import java.util.Calendar
import java.util.concurrent.Executors

// 透明窗口和 RemoteViews 位于同一进程，Intent 只指向内存中的草稿。
class TimeEntryActivity : Activity() {
    private lateinit var session: EntrySession
    internal lateinit var draft: TimeEntry
    private lateinit var start: TextView
    private lateinit var end: TextView
    private lateinit var length: TextView
    private lateinit var category: TextView
    private lateinit var heading: EditText
    private lateinit var notes: EditText
    private lateinit var message: TextView
    private lateinit var submit: TextView
    private lateinit var inputs: LinearLayout
    private lateinit var extras: LinearLayout
    private lateinit var card: LinearLayout
    private var formVisible = false
    internal val requests = Executors.newSingleThreadExecutor()
    private var overlay: Dialog? = null

    internal fun size(name: String) =
        resources.getDimensionPixelSize(resources.getIdentifier("aio_$name", "dimen", packageName))
    internal fun color(name: String) = getColor(resources.getIdentifier("aio_$name", "color", packageName))
    internal val dialogTheme get() = if (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK ==
        Configuration.UI_MODE_NIGHT_YES) android.R.style.Theme_Material_Dialog_Alert
        else android.R.style.Theme_Material_Light_Dialog_Alert

    internal fun panel(background: String, border: Boolean = false) = GradientDrawable().apply {
        setColor(color(background))
        cornerRadius = size("card").toFloat()
        if (border) setStroke(size("hairline"), color("skeletonColor"))
    }
    internal fun column() = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
    internal fun row() = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
    internal fun text(value: String, role: String = "Body", action: (() -> Unit)? = null) =
        TextView(this).apply {
            setTextAppearance(resources.getIdentifier("AioWidget$role", "style", packageName))
            text = value
            gravity = Gravity.CENTER
            if (action != null) {
                minHeight = size("controlMin")
                isFocusable = true
                setOnClickListener { if (!session.working && !isFinishing) action() }
            }
        }

    internal fun field(label: String, max: Int, multiline: Boolean = false) = EditText(this).apply {
        setTextAppearance(resources.getIdentifier("AioWidgetBody", "style", packageName))
        hint = label
        contentDescription = label
        setHintTextColor(color("secondaryTextColor"))
        background = panel("surfaceColor", true)
        setPadding(size("card"), size("inline"), size("card"), size("inline"))
        isSingleLine = !multiline
        inputType = InputType.TYPE_CLASS_TEXT or if (multiline) InputType.TYPE_TEXT_FLAG_MULTI_LINE else 0
        if (multiline) { minLines = 3; gravity = Gravity.TOP or Gravity.START }
        else minHeight = size("controlMin")
        filters = arrayOf(InputFilter.LengthFilter(max))
        isVerticalScrollBarEnabled = false
        isHorizontalScrollBarEnabled = false
        isSaveEnabled = false
    }

    internal fun LinearLayout.append(child: View, gap: String? = "form") {
        addView(child, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply {
            if (gap != null) topMargin = size(gap)
        })
    }
    internal fun LinearLayout.part(child: View, weight: Float = 1f) {
        addView(child, LinearLayout.LayoutParams(0, WRAP_CONTENT, weight))
    }
    internal fun present(dialog: Dialog) {
        overlay?.dismiss()
        overlay = dialog
        dialog.show()
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        if (Build.VERSION.SDK_INT >= 34) {
            overrideActivityTransition(OVERRIDE_TRANSITION_OPEN, 0, 0)
            overrideActivityTransition(OVERRIDE_TRANSITION_CLOSE, 0, 0)
        }
        val active = EntryBook.openDialog(this, intent, ::updateState)
        if (active == null) {
            WidgetState.command(this, "update")
            finish()
            return
        }
        session = active
        val root = FrameLayout(this)
        // 遮罩与表单共用一帧，不让系统先在桌面上单独绘制暗层。
        root.setBackgroundColor(getColor(widgetResource("scrim", "color")))
        root.setOnClickListener { cancel() }
        val pad = size("modal")
        val vertical = size("overlayBlock")
        root.setPadding(pad, vertical, pad, vertical)
        if (Build.VERSION.SDK_INT >= 30) {
            root.setOnApplyWindowInsetsListener { view, insets ->
                val area = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.ime() or WindowInsets.Type.displayCutout())
                view.setPadding(pad + area.left, vertical + area.top, pad + area.right, vertical + area.bottom)
                insets
            }
        }
        card = column().apply {
            isClickable = true
            isFocusableInTouchMode = true
            background = panel("surfaceColor").apply { cornerRadius = (pad + size("detail")).toFloat() }
            setPadding(pad, pad, pad, pad)
        }
        // 只限制弹窗的阅读宽度，键盘和系统栏空间由外层动态避让。
        val maxWidth = size("modalActionMin") * 6
        val width = minOf(maxWidth, resources.displayMetrics.widthPixels - 2 * pad)
        root.addView(card, FrameLayout.LayoutParams(width, WRAP_CONTENT, Gravity.CENTER))
        updateState()
        setContentView(root)
    }

    private fun showPending() {
        if (session.phase == EntryPhase.LOADING) {
            if (formVisible) return
            buildForm()
            fun placeholder(view: TextView, width: Int, height: Int) {
                val fill = panel("skeletonColor").apply { setBounds(0, 0, width, height) }
                view.setCompoundDrawables(fill, null, null, null)
                view.isEnabled = false
            }
            category.contentDescription = "正在读取推荐时段和分类"
            placeholder(category, size("modalActionMin"), size("modal"))
            for (time in listOf(start, end)) placeholder(time, size("modalActionMin"), size("compactRowMin"))
            placeholder(length, size("controlMin"), size("card"))
            heading.isEnabled = false
            notes.isEnabled = false
            submit.isEnabled = false
            submit.background = panel("skeletonColor")
            submit.setTextColor(color("secondaryTextColor"))
        } else {
            formVisible = false
            card.removeAllViews()
            val failure = session.phase == EntryPhase.FAILED
            card.append(text(if (failure) session.error else "今天已全部记录"), null)
            card.append(text(if (failure) "重试" else "返回", "Value") {
                if (failure) EntryBook.retryDialog(this, session) else finish()
            })
        }
    }

    private fun buildForm() {
        formVisible = true
        card.removeAllViews()
        inputs = column()
        val scroll = ScrollView(this).apply {
            isVerticalScrollBarEnabled = false
            addView(inputs)
        }
        card.addView(scroll, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT, 1f))
        val now = Calendar.getInstance()
        val weekday = "日一二三四五六"[now.get(Calendar.DAY_OF_WEEK) - 1]
        val dateLabel = "${now.get(Calendar.MONTH) + 1}月${now.get(Calendar.DAY_OF_MONTH)}日  周$weekday"
        inputs.append(formRow(dateLabel).apply {
            setCompoundDrawablesWithIntrinsicBounds(icon("ant-design:calendar-outlined", "#8b8f99", 22), null, null, null)
        }, null)
        category = formRow("") { chooseCategory() }
        inputs.append(category)
        start = text("", "Time") { pickTime(true) }
        end = text("", "Time") { pickTime(false) }
        length = text("", "Caption")
        val times = row().apply {
            val space = size("inline")
            setPadding(space, space, space, space)
            background = panel("surfaceColor", true)
            part(timeColumn("开始", start))
            part(column().apply {
                gravity = Gravity.CENTER
                addView(length, WRAP_CONTENT, WRAP_CONTENT)
                val arrow = object : View(this@TimeEntryActivity) {
                    override fun onDraw(canvas: Canvas) {
                        val pen = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                            color = color("secondaryTextColor")
                            style = Paint.Style.STROKE
                            strokeWidth = size("hairline").toFloat()
                        }
                        val y = height / 2f
                        val right = this.width - pen.strokeWidth
                        val tip = size("detail").toFloat()
                        canvas.drawLine(0f, y, right, y, pen)
                        canvas.drawPath(Path().apply {
                            moveTo(right - tip, y - tip); lineTo(right, y); lineTo(right - tip, y + tip)
                        }, pen)
                    }
                }
                addView(arrow, size("compactRowMin"), size("tabBarIcon"))
            })
            part(timeColumn("结束", end))
        }
        inputs.append(times)
        extras = column()
        inputs.append(extras, null)
        heading = field("标题", 50)
        notes = field("描述", 200, true)
        inputs.append(heading)
        inputs.append(notes)
        message = text("", "Caption").apply {
            visibility = View.GONE
            gravity = Gravity.START
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
        card.append(message, "inline")
        submit = text("保存", "Primary") { save() }.apply { background = panel("accentColor") }
        card.append(submit, "modal")
        card.requestFocus()
    }

    private fun showForm() {
        draft = requireNotNull(session.entry)
        if (!formVisible) buildForm()
        for (field in listOf(start, end, length, category)) {
            field.setCompoundDrawables(null, null, null, null)
            field.isEnabled = true
        }
        submit.background = panel("accentColor")
        submit.setTextColor(color("surfaceColor"))
        heading.setText(draft.title)
        notes.setText(draft.description)
        renderFields()
    }

    private fun formRow(label: String, click: (() -> Unit)? = null) = text(label, "Body", click).apply {
        gravity = Gravity.START or Gravity.CENTER_VERTICAL
        setPadding(size("card"), size("detail"), size("card"), size("detail"))
        minHeight = size("controlMin") + size("inline")
        background = panel("surfaceColor", true)
        compoundDrawablePadding = size("card")
    }

    private fun icon(name: String, tint: String, dp: Int) =
        BitmapDrawable(resources, TimeIcons.get(this, name, widgetInk(tint), dp))

    private fun timeColumn(label: String, value: TextView) = column().apply {
        gravity = Gravity.CENTER_HORIZONTAL
        append(text(label, "Caption"), null)
        addView(value, WRAP_CONTENT, WRAP_CONTENT)
        setOnClickListener { if (value.isEnabled) value.performClick() }
    }

    internal fun report(error: String) {
        message.text = error
        message.visibility = if (error.isBlank()) View.GONE else View.VISIBLE
    }

    private fun renderFields() {
        category.text = draft.category?.name ?: "选择分类"
        category.setCompoundDrawablesWithIntrinsicBounds(
            icon(draft.category?.icon ?: "ant-design:appstore-outlined", draft.category?.color ?: "#8b8f99", 22),
            null, icon("ant-design:right-outlined", "#8b8f99", 18), null)
        category.contentDescription = "分类，" + (draft.category?.path ?: category.text)
        start.text = clock(draft.time.start)
        start.contentDescription = "开始时间 " + start.text
        end.text = clock(draft.time.end)
        end.contentDescription = "结束时间 " + end.text
        val hours = draft.time.length / 60
        val minutes = draft.time.length % 60
        length.text = (if (hours > 0) "${hours}小时" else "") + if (minutes > 0) "${minutes}分" else ""
        report("")
        renderExtras()
    }

    // 原生滚轮保留键盘编辑、手势和无障碍操作，数字沿用首页选中时间的排版。
    private fun styleWheels(view: View) {
        if (Build.VERSION.SDK_INT < 29) return
        if (view is NumberPicker) {
            view.textSize = size("wheelNumber").toFloat()
            view.setTextColor(color("navigationColor"))
        } else if (view is ViewGroup) {
            for (i in 0 until view.childCount) styleWheels(view.getChildAt(i))
        }
    }

    private fun pickTime(first: Boolean) {
        val value = if (first) draft.time.start else draft.time.end
        val label = if (first) "开始时间" else "结束时间"
        val dialog = Dialog(this, dialogTheme)
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
        dialog.setCanceledOnTouchOutside(true)
        val picker = layoutInflater.cloneInContext(dialog.context)
            .inflate(widgetResource("picker", "layout"), null) as TimePicker
        picker.setIs24HourView(true)
        picker.hour = value / 60
        picker.minute = value % 60
        styleWheels(picker)
        val feedback = text("", "Caption").apply {
            visibility = View.GONE
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
        picker.setOnTimeChangedListener { _, _, _ -> feedback.visibility = View.GONE }
        fun confirm(selected: Int) {
            if (!current()) { finish(); return }
            try {
                draft = draft.changeTime(first, selected)
                renderFields()
                dialog.dismiss()
            } catch (e: EntryError) {
                feedback.text = clock(selected) + "  " + e.message
                feedback.visibility = View.VISIBLE
            }
        }
        val actions = row().apply {
            part(text("取消") { dialog.dismiss() })
            part(text("此刻") { confirm(minute(Calendar.getInstance())) }.apply {
                contentDescription = label + "设为此刻"
            })
            part(text("确定", "Value") {
                // 数字键盘输入要先提交到原生滚轮。
                picker.clearFocus()
                confirm(picker.hour * 60 + picker.minute)
            })
        }
        val pad = size("modal")
        dialog.setContentView(column().apply {
            setPadding(size("inline"), pad, size("inline"), size("detail"))
            append(text(label, "Heading"), null)
            append(picker, null)
            append(feedback, null)
            append(actions, "inline")
        })
        presentPicker(dialog, size("modalActionMin") * 4)
    }

    // 时间与分类共用浮层样式。只压暗下面的表单，避免在桌面再叠一层系统暗幕。
    internal fun presentPicker(dialog: Dialog, maxWidth: Int) {
        val pad = size("modal")
        val radius = (pad + size("detail")).toFloat()
        dialog.window?.apply {
            clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
            setWindowAnimations(0)
            setBackgroundDrawable(panel("surfaceColor", true).apply { cornerRadius = radius })
            setLayout(minOf(maxWidth, resources.displayMetrics.widthPixels - 2 * pad), WRAP_CONTENT)
        }
        card.foreground = GradientDrawable().apply {
            cornerRadius = radius
            setColor(getColor(widgetResource("scrim", "color")))
        }
        dialog.setOnDismissListener { card.foreground = null }
        present(dialog)
    }

    private fun chooseCategory() {
        showCategoryPicker { category ->
            val next = draft.copy(category = category)
            draft = if (next.relationType == draft.relationType) next else next.copy(related = null)
            renderFields()
        }
    }

    internal fun renderExtras() {
        extras.removeAllViews()
        val type = draft.relationType
        if (type != null) {
            val group = row()
            group.part(text(draft.related?.title ?: if (type == 1) "关联阅读" else "关联观影", "Value") {
                chooseWork(type)
            })
            if (draft.related != null) group.addView(text("解除") {
                draft = draft.copy(related = null)
                renderExtras()
            }, size("modalActionMin"), WRAP_CONTENT)
            extras.append(group, "detail")
        }
        if (draft.sport || draft.exercises.isNotEmpty()) {
            draft.exercises.forEachIndexed { index, item ->
                val group = row()
                group.part(text(item.label + "   × " + item.count, "Body") { exerciseCount(item, index) })
                group.addView(text("移除") {
                    draft = draft.copy(exercises = draft.exercises.filterIndexed { i, _ -> i != index })
                    renderExtras()
                }, size("modalActionMin"), WRAP_CONTENT)
                extras.append(group, "detail")
            }
            extras.append(text("＋ 添加运动", "Value") { chooseExercise() }, "detail")
        }
    }

    internal fun current() = !isFinishing && !isDestroyed && EntryBook.current(this, session)

    private fun save() {
        val next = draft.copy(title = heading.text.toString(), description = notes.text.toString())
        try { next.validate() } catch (e: EntryError) { report(e.message.orEmpty()); return }
        if (!EntryBook.save(this, session, next)) { updateState(); return }
        updateState()
    }

    private fun updateState() {
        if (!current()) { finish(); return }
        if (session.entry == null) { showPending(); return }
        if (!::draft.isInitialized) showForm()
        val saving = session.phase == EntryPhase.SAVING
        submit.text = if (saving) "保存中" else "保存"
        submit.isEnabled = !saving
        heading.isEnabled = !saving
        notes.isEnabled = !saving
        report(session.error)
    }

    private fun cancel() { if (session.phase != EntryPhase.SAVING) finish() }
    @Deprecated("Activity back")
    override fun onBackPressed() = cancel()
    override fun onStop() {
        super.onStop()
        if (!isChangingConfigurations && !isFinishing) finish()
    }
    override fun onDestroy() {
        overlay?.dismiss()
        requests.shutdownNow()
        if (::session.isInitialized) EntryBook.closeDialog(session)
        super.onDestroy()
    }
}

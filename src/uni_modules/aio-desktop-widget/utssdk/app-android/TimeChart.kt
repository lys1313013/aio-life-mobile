package uts.sdk.modules.aioDesktopWidget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.util.LruCache
import com.caverock.androidsvg.SVG
import org.json.JSONObject
import kotlin.math.*

internal fun Context.widgetResource(name: String, type: String = "id") =
    resources.getIdentifier("aio_time_$name", type, packageName)
internal fun Context.widgetColor(name: String) = getColor(resources.getIdentifier("aio_$name", "color", packageName))
internal fun widgetInk(value: String, fallback: Int = Color.rgb(148, 163, 184)) =
    if (value.matches(Regex("#[a-fA-F0-9]{6}"))) Color.parseColor(value) else fallback

// 对齐 color-contrast.ts，只调整低对比度的文字，图标和图表保留分类原色。
internal fun recordInk(color: Int, surface: Int): Int {
    fun channel(c: Int): Double {
        val value = c / 255.0
        return if (value <= 0.04045) value / 12.92 else ((value + 0.055) / 1.055).pow(2.4)
    }
    fun level(c: Int) = 0.2126 * channel(Color.red(c)) + 0.7152 * channel(Color.green(c)) +
        0.0722 * channel(Color.blue(c)) + 0.05
    val base = level(surface)
    val target = if (base / 0.05 > 1.05 / base) 0 else 255
    for (p in 0..100 step 5) {
        fun tint(c: Int) = (c + (target - c) * p / 100.0).roundToInt()
        val ink = Color.rgb(tint(Color.red(color)), tint(Color.green(color)), tint(Color.blue(color)))
        if (max(base, level(ink)) / min(base, level(ink)) >= 4.5) return ink
    }
    return Color.rgb(target, target, target)
}

internal object TimeIcons {
    private val cache = LruCache<String, Bitmap>(48)
    private var catalog: JSONObject? = null

    @Synchronized fun get(ctx: Context, name: String, color: Int, dp: Int): Bitmap {
        val side = (dp * ctx.resources.displayMetrics.density).roundToInt()
        val key = "$name:$color:$side"
        cache.get(key)?.let { return it }
        val bmp = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        runCatching {
            val all = catalog ?: ctx.resources.openRawResource(ctx.widgetResource("icons", "raw")).bufferedReader()
                .use { JSONObject(it.readText()).getJSONObject("icons") }.also { catalog = it }
            val item = all.optJSONObject(name) ?: all.getJSONObject("lucide:tag")
            val box = listOf(item.optInt("left"), item.optInt("top"), item.getInt("width"), item.getInt("height")).joinToString(" ")
            val body = item.getString("body").replace("currentColor", "#%06x".format(color and 0xffffff))
            SVG.getFromString("""<svg xmlns="http://www.w3.org/2000/svg" width="$side" height="$side" viewBox="$box">$body</svg>""")
                .renderToCanvas(canvas)
        }.onFailure {
            canvas.drawCircle(side / 2f, side / 2f, side / 4f, Paint(Paint.ANTI_ALIAS_FLAG).also { it.color = color })
        }
        cache.put(key, bmp)
        return bmp
    }
}

// 4×3 桌面卡片。沿用首页的环宽比例和分钟权重，左右各留三个标注位置。
internal fun timeChart(context: Context, data: JSONObject): Bitmap {
    val scale = context.resources.displayMetrics.density.coerceIn(1f, 2.5f)
    val width = 196f
    val height = 180f
    val bitmap = Bitmap.createBitmap((width * scale).roundToInt(), (height * scale).roundToInt(), Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.scale(scale, scale)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    val res = context.resources
    fun font(name: String) = res.getDimension(res.getIdentifier("aio_$name", "dimen", context.packageName)) /
        res.displayMetrics.density
    fun text(value: String, x: Float, y: Float, size: Float, color: Int, width: Float) {
        paint.style = Paint.Style.FILL
        paint.textAlign = Paint.Align.CENTER
        paint.color = color
        paint.textSize = size
        if (paint.measureText(value) > width) paint.textSize *= width / paint.measureText(value)
        canvas.drawText(value, x, y - (paint.ascent() + paint.descent()) / 2, paint)
    }
    val secondary = context.widgetColor("secondaryTextColor")
    val track = context.widgetColor("skeletonColor")
    text("0", 8f, 5f, font("axis"), secondary, 16f)
    text("24", 8f, height - 6f, font("axis"), secondary, 16f)
    val axis = RectF(4.5f, 12f, 11.5f, height - 12f)
    paint.color = track
    canvas.drawRoundRect(axis, 3.5f, 3.5f, paint)
    canvas.save()
    canvas.clipPath(Path().apply { addRoundRect(axis, 3.5f, 3.5f, Path.Direction.CW) })
    val rows = data.getJSONArray("rows")
    for (i in 0 until rows.length()) {
        val row = rows.getJSONObject(i)
        val top = axis.top + axis.height() * row.getInt("start") / 1440
        paint.color = widgetInk(row.getString("color"))
        canvas.drawRect(axis.left, top, axis.right, top + max(1f / scale, axis.height() * row.getInt("minutes") / 1440), paint)
    }
    canvas.restore()
    val cx = width / 2f + 8f
    val cy = height / 2f
    val radius = 53f
    val labelRadius = radius * 1.2f
    val stroke = radius * 19f / 54f
    val mid = radius - stroke / 2f
    val groups = data.getJSONArray("groups")
    val total = data.getInt("total")
    paint.style = Paint.Style.STROKE
    paint.strokeWidth = stroke
    paint.color = if (groups.length() == 0) track else widgetInk(groups.getJSONObject(0).getString("color"))
    canvas.drawCircle(cx, cy, mid, paint)
    if (total == 0) return bitmap
    val angles = mutableListOf<Double>()
    var minutes = 0
    for (i in 0 until groups.length()) {
        val count = groups.getJSONObject(i).getInt("minutes")
        if (count >= 30 && angles.size < 6) angles.add((minutes + count / 2.0) * 2 * PI / total)
        minutes += count
    }
    val rotation = if (angles.size < 2) 0.0 else (-60..60).minByOrNull { step ->
        val pairs = angles.map { it + step * PI / 60 }.groupBy { sin(it) >= 0 }
        var penalty = abs((pairs[true]?.size ?: 0) - (pairs[false]?.size ?: 0)) * 10000.0 + abs(step) / 60.0
        for (side in pairs.values) {
            val positions = side.map { cos(it) * labelRadius }.sorted()
            for (y in positions) penalty += max(0.0, labelRadius / 2 - abs(y)).pow(2)
            for ((a,b) in positions.zipWithNext()) penalty += max(0.0, 27 - (b-a)).pow(2)
        }
        penalty
    }!! * PI / 60
    var start = Math.toDegrees(rotation).toFloat() - 90f
    val ring = RectF(cx-mid, cy-mid, cx+mid, cy+mid)
    for (i in 0 until groups.length()) {
        val group = groups.getJSONObject(i)
        val sweep = group.getInt("minutes") * 360f / total
        paint.color = widgetInk(group.getString("color"))
        canvas.drawArc(ring, start, sweep, false, paint)
        start += sweep
    }
    text(duration(total), cx, cy, font("total"), context.widgetColor("navigationColor"), 2 * (radius - stroke) - 3)
    for (right in listOf(false, true)) {
        val side = angles.indices.filter { (sin(angles[it] + rotation) >= 0) == right }
            .sortedBy { -cos(angles[it] + rotation) }
        val direction = if (right) 1f else -1f
        var previous = -18f
        side.take(3).forEachIndexed { slot, i ->
            val angle = angles[i] + rotation
            val group = groups.getJSONObject(i)
            val x = cx + sin(angle).toFloat() * radius
            val y = cy - cos(angle).toFloat() * radius
            val last = height - 13f - 27f * (minOf(3,side.size) - slot - 1)
            val target = (cy - cos(angle).toFloat() * labelRadius).coerceIn(max(13f,previous+27f), last)
            previous = target
            paint.style = Paint.Style.STROKE
            paint.strokeWidth = 1f
            paint.color = widgetInk(group.getString("color"))
            val end = cx + direction * (radius + 5)
            canvas.drawPath(Path().apply {
                moveTo(x, y)
                lineTo(cx + direction * (radius + 2), target)
                lineTo(end, target)
            }, paint)
            val labelX = cx + direction * 74
            val name = group.getString("name")
            text(if (name.length > 3) name.take(2) + "…" else name, labelX, target - 6, font("annotation"), secondary, 31f)
            text(duration(group.getInt("minutes")), labelX, target + 6, font("annotation"), secondary, 31f)
        }
    }
    return bitmap
}

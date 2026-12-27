package uts.sdk.modules.aioDesktopWidget

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import org.json.JSONArray
import org.json.JSONObject

internal const val immutableFlags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT

internal fun entryIntent(ctx: Context, id: Int, generation: String, target: String, index: Int = 0): PendingIntent {
    val intent = Intent(ctx, WidgetEntry::class.java).setAction("aio.widget.$id." + target.substringBefore(':') + ".$index")
        .putExtra("target", "$generation:$target")
    // 集合行只能补充记录 ID，目标 Activity、授权代次和动作均由模板固定。
    val flags = if (target != "row") immutableFlags else PendingIntent.FLAG_UPDATE_CURRENT or
        (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
    return PendingIntent.getActivity(ctx, id, intent, flags)
}

internal fun timeRow(ctx: Context, record: JSONObject): RemoteViews {
    val row = RemoteViews(ctx.packageName, ctx.widgetResource("row", "layout"))
    val color = widgetInk(record.getString("color"))
    val ink = recordInk(color, ctx.widgetColor("surfaceColor"))
    val start = clock(record.getInt("start"))
    val length = duration(record.getInt("minutes"))
    row.setTextViewText(ctx.widgetResource("clock"), start)
    row.setTextColor(ctx.widgetResource("clock"), ink)
    row.setTextViewText(ctx.widgetResource("duration"), length)
    row.setTextColor(ctx.widgetResource("duration"), ink)
    row.setImageViewBitmap(ctx.widgetResource("category"), TimeIcons.get(ctx, record.getString("icon"), color, 14))
    row.setContentDescription(ctx.widgetResource("record"), "编辑时迹 $start $length " + record.getString("path"))
    return row
}

private fun collectionRow(ctx: Context, record: JSONObject): RemoteViews =
    timeRow(ctx, record).apply {
        setOnClickFillInIntent(ctx.widgetResource("record"), Intent().putExtra("recordId", record.getString("id")))
    }

@Suppress("DEPRECATION")
internal fun bindRows(ctx: Context, views: RemoteViews, id: Int, generation: String, rows: JSONArray) {
    val list = ctx.widgetResource("list")
    views.setPendingIntentTemplate(list, entryIntent(ctx, id, generation, "row"))
    if (Build.VERSION.SDK_INT >= 31) {
        val items = RemoteViews.RemoteCollectionItems.Builder().setViewTypeCount(1)
        for (index in 0 until rows.length())
            items.addItem(index.toLong(), collectionRow(ctx, rows.getJSONObject(index)))
        views.setRemoteAdapter(list, items.build())
    } else {
        val intent = Intent(ctx, TimeRows::class.java).setData(Uri.parse("aio-time://rows/$id"))
            .putExtra("widget", id).putExtra("owner", generation)
        views.setRemoteAdapter(list, intent)
    }
}

class TimeRows : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent) = object : RemoteViewsFactory {
        private var rows = JSONArray()
        override fun onCreate() = onDataSetChanged()
        override fun onDataSetChanged() {
            rows = WidgetState.rowData(this@TimeRows, intent.getIntExtra("widget", -1),
                intent.getStringExtra("owner").orEmpty())
        }
        override fun onDestroy() { rows = JSONArray() }
        override fun getCount() = rows.length()
        override fun getViewAt(position: Int) = rows.optJSONObject(position)?.let { collectionRow(this@TimeRows, it) }
        override fun getViewTypeCount() = 1
        override fun getLoadingView(): RemoteViews? = null
        override fun hasStableIds() = false
        override fun getItemId(position: Int) = position.toLong()
    }
}

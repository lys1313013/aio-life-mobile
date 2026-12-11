export type WereadChartPoint = { key: string; label: string; detail: string; seconds: number }

export function formatWereadDuration(seconds: number) {
  if (!seconds || seconds <= 0) return '0 分钟'
  if (seconds < 60) return '不足 1 分钟'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return minutes + ' 分钟'
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest > 0 ? hours + ' 小时 ' + rest + ' 分' : hours + ' 小时'
}

// 柱高按周期最大值等比缩放；零值不绘制柱体，日期位置与点击区域由组件保留。
export function wereadBarHeights(buckets: Array<{ seconds: number }>, height: number) {
  const usable = Math.max(16, height)
  const max = Math.max(1, ...buckets.map(bucket => bucket.seconds))
  return buckets.map(bucket => bucket.seconds > 0 ? Math.max(3, Math.round(bucket.seconds / max * usable)) : 0)
}

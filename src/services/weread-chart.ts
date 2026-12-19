import type { BarPoint } from './bar-chart.ts'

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

// 看板和排行只收紧数字与单位间的空格，分钟取整与首页、图表提示一致。
export function formatCompactWereadDuration(seconds: number | null | undefined) {
  return seconds == null ? '—' : formatWereadDuration(seconds).replaceAll(' ', '')
}

export function readingBars(points: WereadChartPoint[]): BarPoint[] {
  return points.map(point => {
    const duration = point.seconds > 0 ? formatWereadDuration(point.seconds) : '未阅读'
    return { key: point.key, label: point.label, value: point.seconds,
      description: point.detail + '，' + duration, tip: point.detail + ' · ' + duration }
  })
}

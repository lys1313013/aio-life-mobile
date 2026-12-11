import type { WereadChartPoint } from '../../../services/weread-chart.ts'
import { calendarWeek } from '../../../services/calendar.ts'

const shanghaiOffset = 8 * 3600
const dayMillis = 86400000

export function wereadTrend(readTimes: Record<string, number> | undefined, period: string, date: string): WereadChartPoint[] {
  const anchor = period === '周' ? calendarWeek(date)?.start ?? date : date
  const [year, month, day] = anchor.split('-').map(Number)
  const values = new Map<string, number>()
  for (const [timestamp, seconds] of Object.entries(readTimes || {})) {
    if (!/^\d+$/.test(timestamp) || typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) continue
    // 统一用北京时间归桶，再用 UTC 方法读取墙上日期，避免客户端时区造成跨日。
    const localDay = new Date((Number(timestamp) + shanghaiOffset) * 1000)
    if (!Number.isFinite(localDay.getTime())) continue
    const iso = localDay.toISOString().slice(0, 10)
    const key = period === '累计' ? iso.slice(0, 4) : period === '年' ? iso.slice(0, 7) : iso
    values.set(key, (values.get(key) ?? 0) + seconds)
  }

  const point = (key: string, label: string, detail: string): WereadChartPoint => ({ key, label, detail, seconds: values.get(key) ?? 0 })
  if (period === '累计') return [...values.keys()].sort().map(y => point(y, y, y + '年'))
  if (period === '年') return Array.from({ length: 12 }, (_, index) => {
    const m = index + 1
    return point(year + '-' + String(m).padStart(2, '0'), String(m), year + '年' + m + '月')
  })

  const count = period === '月' ? new Date(Date.UTC(year, month, 0)).getUTCDate() : 7
  const start = Date.UTC(year, month - 1, period === '月' ? 1 : day)
  return Array.from({ length: count }, (_, index) => {
    const current = new Date(start + index * dayMillis)
    const m = current.getUTCMonth() + 1
    const d = current.getUTCDate()
    return point(current.toISOString().slice(0, 10), period === '月' ? String(d) : m + '/' + d, m + '月' + d + '日')
  })
}

import type { ExerciseStatisticsPoint } from './exercise.ts'
import type { ChartSeries } from '../../../services/chart-options.ts'

// 对齐 Web use-echarts.ts：浅色使用 ECharts 6 的 v5 主题，深色使用 dark 主题。
const lightColors = ['#5470c6', '#91cc75', '#fac858', '#ee6666', '#73c0de', '#3ba272', '#fc8452', '#9a60b4', '#ea7ccc']
const darkColors = ['#5070dd', '#b6d634', '#505372', '#ff994d', '#0ca8df', '#ffd10a', '#fb628b', '#785db0', '#3fbe95']

// 每次只绘制一个自然年；历史年补齐十二个月，当年只展示到当前月。
export function exerciseMonthWindow(labels: string[], series: ChartSeries[], requestedPage = 0, now = new Date()) {
  if (!labels.length) return { labels: [], xLabels: [], series: [], year: '—', page: 0, hasOlder: false, hasNewer: false }
  const firstYear = Number(labels[0].slice(0, 4)), lastYear = Number(labels[labels.length - 1].slice(0, 4))
  const maxPage = lastYear - firstYear
  const page = Math.max(0, Math.min(maxPage, requestedPage))
  const year = lastYear - page
  const count = year === now.getFullYear() ? now.getMonth() + 1 : 12
  const months = Array.from({ length: count }, (_, index) => year + '-' + String(index + 1).padStart(2, '0'))
  const indices = new Map(labels.map((label, index) => [label, index]))
  return {
    labels: months, xLabels: months.map((_, index) => String(index + 1)),
    year: String(year),
    series: series.map(item => ({ ...item, values: months.map(month => {
      const index = indices.get(month)
      return index == null ? 0 : item.values[index]
    }) })),
    page, hasOlder: page < maxPage, hasNewer: page > 0,
  }
}

type ChartType = { id: string; dictLabel?: string; label?: string; path?: string }

// 始终按 ID 计数。同名项目优先展示分类路径，同一路径内再用序号区分。
function chartLabels(types: ChartType[]) {
  const counts = new Map<string, number>()
  const names = types.map(row => row.dictLabel || row.label || '未知类型')
  for (const name of names) counts.set(name, (counts.get(name) || 0) + 1)
  const seen = new Map<string, number>()
  return new Map(types.map((row, i) => {
    const title = counts.get(names[i]) === 1 ? names[i] : row.path || names[i]
    const n = (seen.get(title) || 0) + 1
    seen.set(title, n)
    return [row.id, n === 1 ? title : title + '（' + n + '）'] as const
  }))
}

export function exerciseDistributionChart(points: ExerciseStatisticsPoint[], types: ChartType[], dark = false) {
  const names = chartLabels(types)
  const groups = new Map<string, Set<string>>()
  for (const point of points) {
    const days = groups.get(point.exerciseTypeId) || new Set<string>()
    days.add(point.exerciseDate)
    groups.set(point.exerciseTypeId, days)
  }
  const colors = dark ? darkColors : lightColors
  return [...groups].map(([id, days], index) => ({ name: names.get(id) || id, value: days.size, color: colors[index % colors.length] }))
}

export function exerciseMonthlyChart(points: ExerciseStatisticsPoint[], types: ChartType[], dark = false) {
  const labels = [...new Set(points.map(item => item.exerciseDate.slice(0, 7)))].sort()
  const names = chartLabels(types)
  const months: Record<string, Map<string, Set<string>>> = {}
  for (const item of points) {
    const id = item.exerciseTypeId
    const month = item.exerciseDate.slice(0, 7)
    const byType = months[month] || (months[month] = new Map())
    const days = byType.get(id) || new Set<string>()
    days.add(item.exerciseDate)
    byType.set(id, days)
  }
  // 与 Web monthlyStats / allTypes 相同：先按月份遇到的顺序，再按月内类型顺序分配色号。
  const categories = [...new Set(Object.values(months).flatMap(month => [...month.keys()]))]
  const colors = dark ? darkColors : lightColors
  return {
    labels,
    series: categories.map((id, index) => ({
      name: names.get(id) || id,
      color: colors[index % colors.length],
      values: labels.map(month => months[month].get(id)?.size || 0),
    })),
  }
}

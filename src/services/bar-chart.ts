export type BarPoint = { key: string; label: string; value: number; description: string; tip?: string }

// 简单柱图只绘制正值，零值仍保留横轴位置和点击区域。
export function barHeights(points: Array<{ value: number }>, height: number) {
  const usable = Math.max(16, height)
  const max = Math.max(1, ...points.map(point => point.value))
  return points.map(point => point.value > 0 ? Math.max(3, Math.round(point.value / max * usable)) : 0)
}

// 一个图表实例只在新周期首次有数据时入场。同周期保留原节点的延迟，刷新或恢复图例不重播。
export function createBarEntrance() {
  let period: string | undefined
  let delays: Partial<Record<string, number>> | undefined
  return (nextPeriod: string, keys: string[], active = true) => {
    if (period !== nextPeriod) {
      period = nextPeriod
      delays = undefined
    }
    if (delays) {
      const previous = delays
      delays = active ? Object.fromEntries(keys.filter(key => previous[key] != null).map(key => [key, previous[key]])) : {}
    } else if (active && keys.length) {
      const step = Math.min(44, 220 / Math.max(1, keys.length - 1))
      delays = Object.fromEntries(keys.map((key, index) => [key, Math.round(index * step)]))
    }
    return delays ?? {}
  }
}

type BarLayout = {
  name: string
  color: string
  points: { bar?: { x: number; y: number; width: number; height: number } }[]
}
type BarColumn = {
  key: string
  left: number
  width: number
  top: number
  bottom: number
  negative: boolean
  segments: { key: string; color: string; top: number; height: number }[]
}

// 复用图表引擎的最终像素坐标。堆叠段共用一个缩放原点，退款等负值从零轴向下展开。
export function layoutBarColumns(series: BarLayout[], stacked: boolean) {
  const columns = new Map<string, BarColumn>()
  for (const item of series) {
    item.points.forEach(({ bar }, index) => {
      if (!bar || !bar.height || bar.width <= 0 || !Number.isFinite(bar.x + bar.width + bar.y + bar.height)) return
      const negative = bar.height > 0
      const key = index + ':' + (negative ? '-' : '+') + (stacked ? '' : item.name)
      const top = Math.min(bar.y, bar.y + bar.height)
      const bottom = Math.max(bar.y, bar.y + bar.height)
      let column = columns.get(key)
      if (!column) {
        column = { key, left: bar.x, width: bar.width, top, bottom, negative, segments: [] }
        columns.set(key, column)
      }
      column.top = Math.min(column.top, top)
      column.bottom = Math.max(column.bottom, bottom)
      column.segments.push({ key: item.name, color: item.color, top, height: Math.abs(bar.height) })
    })
  }
  return Array.from(columns.values()).sort((a, b) => a.left - b.left)
}

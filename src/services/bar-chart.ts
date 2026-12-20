export type BarPoint = { key: string; label: string; value: number; description: string; tip?: string }

// 简单柱图只绘制正值，零值仍保留横轴位置和点击区域。
export function barHeights(points: Array<{ value: number }>, height: number) {
  const usable = Math.max(16, height)
  const max = Math.max(1, ...points.map(point => point.value))
  return points.map(point => point.value > 0 ? Math.max(3, Math.round(point.value / max * usable)) : 0)
}

export type BarAnimations = Partial<Record<string, { animationDelay: string; animationDuration: string }>>
type EntranceBar = { key: string; height: number }

function barTimings(bars: EntranceBar[]): BarAnimations {
  const tallest = Math.max(...bars.map(bar => bar.height))
  // 随柱数放缓整组节奏，密集图每柱至少约 5 帧（60 Hz）。
  const step = Math.min(600, 800 / Math.sqrt(bars.length), 3000 / bars.length)
  let elapsed = 0
  return Object.fromEntries(bars.map(({ key, height }, index) => {
    // 高柱多留时间，矮柱也能看清。首尾舒缓，中段稍快，等高柱也有节奏变化。
    const progress = index / Math.max(1, bars.length - 1)
    const pace = 1 - 0.12 * Math.sin(Math.PI * progress)
    const travel = 0.55 + 0.45 * Math.sqrt(height / tallest)
    const duration = Math.max(80, Math.round(step * travel * pace))
    const delay = elapsed
    elapsed += duration
    return [key, { animationDelay: delay + 'ms', animationDuration: duration + 'ms' }]
  }))
}

// 同周期刷新保留原节点的时间段，移除后恢复的柱子不重播。
export function createBarEntrance() {
  let period: string | undefined
  let animations: BarAnimations | undefined
  return (nextPeriod: string, bars: EntranceBar[], active = true) => {
    if (period !== nextPeriod) {
      period = nextPeriod
      animations = undefined
    }
    if (animations) {
      const previous = animations
      animations = active ? Object.fromEntries(bars.filter(bar => previous[bar.key]).map(bar => [bar.key, previous[bar.key]])) : {}
    } else if (active && bars.length) {
      animations = barTimings(bars)
    }
    return animations ?? {}
  }
}

type BarLayout = {
  name: string
  color: string
  points: { bar?: { x: number; y: number; width: number; height: number } }[]
}
type BarColumn = {
  key: string
  labelKey: string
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
        column = { key, labelKey: stacked ? String(index) : item.name + index, left: bar.x, width: bar.width, top, bottom, negative, segments: [] }
        columns.set(key, column)
      }
      column.top = Math.min(column.top, top)
      column.bottom = Math.max(column.bottom, bottom)
      column.segments.push({ key: item.name, color: item.color, top, height: Math.abs(bar.height) })
    })
  }
  return Array.from(columns.values()).sort((a, b) => a.left - b.left)
}

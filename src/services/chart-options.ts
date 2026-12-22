import spacing from '../styles/spacing.json'
import typography from '../styles/typography.json'

export type ChartSeries = { name: string; color?: string; values: number[]; valueLabels?: string[]; tooltipName?: string }
export const chartHeight = 228 // Canvas geometry, including axes.
export const trendChartHeight = 202 // 含横纵轴，绘图区可容纳五个分类的浮层。
const palette = ['#427bea', '#e05260', '#20a574', '#e7a638', '#9560c6']

export function colorChartSeries(series: ChartSeries[]) {
  return series.map((item, index) => ({ ...item,
    color: /^#[\da-f]{6}$/i.test(item.color || '') ? item.color! : palette[index % palette.length],
  }))
}
export function validateChartData(labels: string[], series: ChartSeries[]) {
  for (const item of series) {
    if (!Array.isArray(item.values) || item.values.length !== labels.length || item.values.some(value => !Number.isFinite(value))) {
      throw new Error('图表数据与标签不一致')
    }
  }
}
export function chartAxisLabel(value: number) {
  const magnitude = Math.abs(value)
  if (magnitude >= 100000000) return Number((value / 100000000).toFixed(1)) + '亿'
  if (magnitude >= 10000) return Number((value / 10000).toFixed(1)) + '万'
  return String(Number(value.toFixed(4)))
}
function shortBarAmount(value: number) {
  const magnitude = Math.abs(value)
  if (magnitude >= 1e8) return Number((value / 1e8).toFixed(0)) + '亿'
  if (magnitude >= 1e4) return Number((value / 1e4).toFixed(0)) + '万'
  if (magnitude >= 1000) return Number((value / 1000).toFixed(1)) + '千'
  return String(value)
}
function barAmountWidth(text: string) {
  const punctuation = text.match(/[.,]/g)?.length ?? 0
  const width = text.length * 0.6 - punctuation * 0.3 + (/[万亿千]/.test(text) ? 0.4 : 0)
  return Math.ceil(typography.roles['chart-label'].size * width)
}

// 趋势图的低点可能夹在两根高柱之间。按标注所在行的空隙排版，点选仍显示完整金额。
export function layoutTrendAmount(value: number, formatted: string, x: number, top: number, left: number, right: number,
  columns: { left: number; width: number; top: number; bottom: number }[]) {
  const { lineHeight } = typography.roles['chart-label']
  for (const bar of columns) {
    if (bar.top >= top + lineHeight || bar.bottom <= top) continue
    if (bar.left + bar.width <= x) left = Math.max(left, bar.left + bar.width)
    if (bar.left >= x) right = Math.min(right, bar.left)
  }
  const compact = formatted.replace(/\.00$/, '')
  const text = [formatted, compact, compact.replace(/,/g, ''), chartAxisLabel(value)]
    .find(label => barAmountWidth(label) + spacing.detail <= right - left) ?? shortBarAmount(value)
  const width = Math.min(right - left, barAmountWidth(text) + spacing.detail)
  return { text, top, width, left: Math.max(left, Math.min(right - width, x - width / 2)) }
}

// Reserve both endpoint labels before filling the axis with labels that fit.
export function layoutChartAxisLabels(labels: string[], points: number[], width: number, labelWidths: number[], compactStep = 1) {
  const candidates = labels.flatMap((label, index) => {
    const x = points[index]
    if (!Number.isFinite(x)) return []
    const labelWidth = Math.min(width, Math.ceil(labelWidths[index] ?? label.length * typography.roles.caption.size))
    return [{ label, index, left: Math.max(0, Math.min(width - labelWidth, x - labelWidth / 2)), width: labelWidth }]
  })
  if (candidates.length <= 1) return candidates
  const last = candidates[candidates.length - 1]
  const visible = [candidates[0]]
  // 窄屏趋势图按固定周期取样，避免逐个塞入日期后只在末尾跳过一期。
  const sparse = compactStep > 1 && candidates.some((item, i) => i > 0 &&
    item.left < candidates[i - 1].left + candidates[i - 1].width + spacing.section)
  for (const item of candidates.slice(1, -1)) {
    if (sparse && item.index % compactStep !== 0) continue
    const previous = visible[visible.length - 1]
    if (item.left >= previous.left + previous.width + spacing.detail && item.left + item.width + spacing.detail <= last.left) visible.push(item)
  }
  if (last.left >= visible[visible.length - 1].left + visible[visible.length - 1].width + spacing.detail) visible.push(last)
  return visible
}

// 并列柱的横轴坐标是整组中心，金额需对准各自的实际柱顶。
export function layoutGroupedBarLabels(series: any[], width: number, left: number) {
  const { lineHeight } = typography.roles['chart-label']
  const bars = series.flatMap(item => item.points.flatMap(({ bar, value }, index) => {
    if (!bar || !Number.isFinite(bar.x) || !Number.isFinite(bar.y + bar.height)) return []
    return [{ key: item.name + index, index, value, left: bar.x, width: bar.width,
      top: Math.min(bar.y, bar.y + bar.height), bottom: Math.max(bar.y, bar.y + bar.height) }]
  }))
  const labels: { key: string; index: number; text: string; left: number; top: number; width: number }[] = []
  for (const bar of bars) {
    const text = chartAxisLabel(bar.value), short = shortBarAmount(bar.value)
    const center = bar.left + bar.width / 2
    // 同高的相邻金额错开一行，仍放不下时由点选明细保留精确值。
    const candidates = text === short ? [text] : [text, short]
    for (let i = 0; i <= candidates.length; i++) {
      const stagger = i === candidates.length
      const candidate = stagger ? short : candidates[i]
      const top = bar.top - lineHeight - spacing.detail - (stagger ? lineHeight + spacing.micro : 0)
      if (top < 0) break
      const w = barAmountWidth(candidate)
      if (w > width - left) continue
      const x = Math.max(left, Math.min(center - w / 2, width - w))
      const overlaps = (other: { left: number; width: number }) =>
        x < other.left + other.width + spacing.hairline && x + w + spacing.hairline > other.left
      if (labels.some(other => Math.abs(top - other.top) < lineHeight + spacing.micro && overlaps(other))) continue
      if (bars.some(other => other.top < top + lineHeight && other.bottom > top && overlaps(other))) continue
      labels.push({ key: bar.key, index: bar.index, text: candidate, left: x, top, width: w })
      break
    }
  }
  return labels
}

// 使用引擎实际绘制的色块尺寸，窄柱和薄色块不强塞标签。
export function layoutStackedBarLabels(series: any[], width: number, left: number) {
  const segments: any[] = [], totals: any[] = []
  const line = typography.roles['chart-label'].lineHeight
  const count = Math.max(0, ...series.map(item => item.points.length))
  for (let index = 0; index < count; index++) {
    let total = 0, top = Infinity, center = 0, barWidth = 0
    for (const item of series) {
      const point = item.points[index], bar = point?.bar
      if (!bar || point.value <= 0 || !Number.isFinite(bar.y)) continue
      const barTop = Math.min(bar.y, bar.y + bar.height)
      total += point.value
      top = Math.min(top, barTop)
      center = bar.x + bar.width / 2
      barWidth = Math.abs(bar.width)
      const text = String(point.value)
      if (Math.abs(bar.height) < line + spacing.micro || barWidth < text.length * typography.roles['chart-label'].size * 0.6 + spacing.detail) continue
      const rgb = item.color.slice(1).match(/.{2}/g).map(value => parseInt(value, 16))
      const brightness = (rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114) / 1000
      segments.push({ key: item.name + index, text, left: bar.x, width: barWidth,
        top: barTop + (Math.abs(bar.height) - line) / 2, color: brightness > 160 ? '#202124' : '#ffffff' })
    }
    if (total > 0) {
      const text = String(total), labelWidth = Math.min(width - left, Math.max(barWidth, text.length * typography.roles['chart-label'].size))
      totals.push({ key: index, text, width: labelWidth,
        left: Math.max(left, Math.min(width - labelWidth, center - labelWidth / 2)), top: Math.max(0, top - line - spacing.detail) })
    }
  }
  return { segments, totals }
}
export function buildChartOption(labels: string[], series: ChartSeries[], settings: {
  dark: boolean; kind: string; selected: number; selectionActive: boolean; showScale: boolean; width: number; gridTop?: number; gridRight?: number; roundedBars?: boolean; separateBars?: boolean; stacked?: boolean; slimBars?: boolean; integerValues?: boolean
  axisUnit?: string
}) {
  validateChartData(labels, series)
  const trend = settings.kind === 'trend'
  const axisColor = settings.dark ? '#737985' : '#c9cdd5'
  const gridColor = settings.dark ? '#34373d' : '#e8eaef'
  // 并列柱由 ECharts 按可见系列数分配组内宽度，不能每根都占半个周期。
  const barSize = !settings.stacked && settings.roundedBars && series.length > 1
    ? { barGap: '50%', barCategoryGap: '25%', barMaxWidth: 24 }
    : settings.stacked && !settings.slimBars ? { barWidth: '72%', barMaxWidth: 64 }
    : settings.slimBars || settings.roundedBars ? { barWidth: '50%', barMaxWidth: 32 } : { barMaxWidth: 24 }
  const positiveEnds: number[] = [], negativeEnds: number[] = []
  if (settings.roundedBars && settings.stacked) {
    // ECharts 分别堆叠正值和负值，末端以当前可见分类为准。
    series.forEach((item, seriesIndex) => item.values.forEach((value, index) => {
      if (value > 0) positiveEnds[index] = seriesIndex
      if (value < 0) negativeEnds[index] = seriesIndex
    }))
  }
  return {
    animation: false,
    textStyle: { fontFamily: typography.families.canvas, fontSize: typography.roles.caption.size },
    // ChartCanvas measures the actual formatted Y ticks before flushing the canvas.
    grid: { left: spacing.detail, right: settings.gridRight ?? spacing.inline,
      top: settings.gridTop ?? (settings.roundedBars || settings.stacked ? typography.roles['chart-label'].lineHeight * 2 + spacing.inline : spacing.section),
      bottom: typography.roles.caption.lineHeight + spacing.section },
    xAxis: {
      type: 'category', data: labels, boundaryGap: settings.kind === 'bar',
      axisLine: { show: !trend, onZero: false, lineStyle: { color: axisColor } },
      axisTick: { show: false }, axisLabel: { show: false, margin: trend ? spacing.inline : spacing.detail },
    },
    yAxis: {
      type: 'value', splitNumber: 4,
      ...(settings.integerValues ? { minInterval: 1 } : {}),
      axisLine: { show: settings.showScale && !trend, lineStyle: { color: axisColor } },
      axisTick: { show: false },
      axisLabel: { show: false, margin: trend ? spacing.inline : spacing.micro,
        ...(trend && settings.axisUnit ? { formatter: '{value}' + settings.axisUnit } : {}) },
      splitLine: { show: settings.showScale, lineStyle: { color: gridColor, width: spacing.hairline, ...(settings.stacked || trend ? { type: 'dashed' } : {}) } },
    },
    series: series.map((item, seriesIndex) => ({
      name: item.name, type: settings.kind === 'bar' ? 'bar' : 'line',
      ...(settings.stacked ? { stack: 'total' } : {}),
      ...barSize,
      data: item.values.map((value, index) => {
        const isStackEnd = (value < 0 ? negativeEnds[index] : positiveEnds[index]) === seriesIndex && value !== 0
        return { value,
          symbolSize: settings.selectionActive && index === settings.selected ? 6 : 4,
          itemStyle: {
            // 动画柱由视图层绘制，画布和微信静态 SVG 只保留坐标与网格。
            opacity: settings.separateBars ? 0 : settings.kind === 'bar' && settings.selectionActive && index !== settings.selected ? 0.45 : 1,
            ...(settings.roundedBars && (!settings.stacked || isStackEnd)
              ? { borderRadius: value < 0 ? [0, 0, 4, 4] : [4, 4, 0, 0] } : {}),
          },
        }
      }),
      itemStyle: { color: item.color }, lineStyle: { width: 2, color: item.color },
      // 选中点由视图层绘制。曲线只沿时间方向平滑，保留每期峰谷和零值。
      showSymbol: !trend && labels.length <= 18, symbol: 'circle', smooth: trend ? 0.24 : false,
      ...(trend ? { smoothMonotone: 'x' } : {}),
      clip: true, emphasis: { disabled: true },
    })),
  }
}

// 命中环形扇区时排除中心留白，并处理跨越零度的起止角度。
export function pieSectorAt(sectors: any[], x: number, y: number) {
  const circle = Math.PI * 2
  const normalize = (angle: number) => (angle % circle + circle) % circle
  return sectors.findIndex(sector => {
    if (!sector || !Number.isFinite(sector.startAngle) || sector.endAngle === sector.startAngle) return false
    const dx = x - sector.cx, dy = y - sector.cy, radius = Math.hypot(dx, dy)
    if (radius < sector.r0 || radius > sector.r) return false
    const angle = Math.atan2(dy, dx)
    const offset = normalize(sector.clockwise === false ? sector.startAngle - angle : angle - sector.startAngle)
    return offset <= Math.abs(sector.endAngle - sector.startAngle) + 0.000001
  })
}

// Each instance owns its canvas context; no global override can steal another chart.
export function createChartSurface(context: any) {
  const node = context.canvas
  return {
    getContext: () => context,
    get width() { return node.width },
    set width(value) { node.width = value },
    get height() { return node.height },
    set height(value) { node.height = value },
  }
}

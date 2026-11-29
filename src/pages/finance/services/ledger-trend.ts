type LedgerMonth = { month: number; detail: { typeId?: string; typeName?: string; amount: number }[] }
type LedgerCategory = { name: string; color: string; values: number[]; value: number }

const palette = [
  '#427bea', '#20a574', '#e7a638', '#9560c6', '#e05260', '#29a4b8', '#cf773e', '#688747',
  '#d669a3', '#6c80ad', '#b48c39', '#249185', '#9a656e', '#6874cc', '#9bb849', '#ac713e',
]

export function financeChartColor(index: number) {
  if (index < palette.length) return palette[index]
  // 扩展色板时沿色相环均匀取色，返回画布和图例共用的六位 Hex。
  const hue = (index * 137.508) % 360
  const channel = (offset: number) => {
    const k = (offset + hue / 30) % 12
    const value = 0.52 - 0.30 * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(255 * value).toString(16).padStart(2, '0')
  }
  return '#' + channel(0) + channel(8) + channel(4)
}

// 同一分类跨年共用颜色。字典未设色时，从财务图表色板分配。
export function ledgerCategoryColors(months: LedgerMonth[], types: { id: string; color?: string }[]) {
  const byId = new Map(types.map(type => [type.id, type.color]))
  const colors = new Map<string, string>()
  for (const month of months) {
    for (const item of month.detail) {
      const name = item.typeName || '未分类'
      const color = item.typeId ? byId.get(item.typeId) : undefined
      if (color && /^#[\da-f]{6}$/i.test(color)) colors.set(name, color.toLowerCase())
      else if (!colors.has(name)) colors.set(name, '')
    }
  }
  const used = new Set(colors.values())
  let index = 0
  for (const [name, color] of colors) {
    if (color) continue
    let fallback = financeChartColor(index++)
    while (used.has(fallback)) fallback = financeChartColor(index++)
    used.add(fallback)
    colors.set(name, fallback)
  }
  return colors
}

export function ledgerTrend(months: LedgerMonth[], colors: Map<string, string>) {
  const byName = new Map<string, LedgerCategory>()
  const totals = months.map((month, index) => {
    let total = 0
    for (const item of month.detail) {
      const name = item.typeName || '未分类'
      let category = byName.get(name)
      if (!category) {
        category = { name, color: colors.get(name)!, values: Array(months.length).fill(0), value: 0 }
        byName.set(name, category)
      }
      const cents = Math.round(item.amount * 100)
      category.values[index] += cents
      category.value += cents
      total += cents
    }
    return total / 100
  })
  const categories = Array.from(byName.values()).sort((a, b) => b.value - a.value)
    .map(item => ({ ...item, value: item.value / 100, values: item.values.map(cents => cents / 100) }))
  return { labels: months.map(row => row.month + '月'), totals, categories }
}

import { ringRadius, summaryDonutLabels, summaryDonutRotation } from '../../services/dashboard-format.ts'

export type TimeDonutGroup = { id: string; name: string; color: string; minutes: number }
export type TimeDonutSector = { color: string; start: number; end: number; corner: number }

// 引导线从环的外缘开始，Canvas 与微信 SVG 共用同一组半径。
export const donutWidth = 12
export const donutRadius = ringRadius - donutWidth / 2

export function timeDonutSectors(groups: TimeDonutGroup[]): TimeDonutSector[] {
  const rows = groups.filter(group => group.minutes > 0)
  const total = rows.reduce((sum, group) => sum + group.minutes, 0)
  let angle = -Math.PI / 2 + summaryDonutRotation(rows)
  return rows.map(group => {
    const start = angle
    const sweep = group.minutes / total * Math.PI * 2
    angle += sweep
    // 在各分类自己的弧长内留缝和收圆角，短记录缩小留白，单分类保持整环。
    const length = rows.length === 1 ? 0 : sweep * donutRadius
    const halfGap = Math.min(1, length / 8)
    const corner = Math.min(1.5, length / 5)
    const inset = (halfGap + corner) / donutRadius
    return { color: group.color, start: start + inset, end: angle - inset, corner }
  })
}

function attribute(value: string) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
    .replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function point(radius: number, angle: number) {
  return `${88 + Math.cos(angle) * radius},${88 + Math.sin(angle) * radius}`
}

// 微信用普通 image 随卡片滚动，透明缝隙透出所在主题的卡片底色。
export function timeDonutImage(groups: TimeDonutGroup[], dark: boolean) {
  const rows = timeDonutSectors(groups)
  let body = ''
  if (rows.length <= 1) {
    const color = rows[0]?.color || (dark ? '#45474d' : '#c9c9cc')
    body = `<circle cx="88" cy="88" r="${donutRadius}" fill="none" stroke="${attribute(color)}" stroke-width="${donutWidth}"/>`
  } else {
    for (const { start, end, corner, color } of rows) {
      const outer = donutRadius + donutWidth / 2 - corner
      const inner = donutRadius - donutWidth / 2 + corner
      const large = end - start > Math.PI ? 1 : 0
      const path = `M${point(outer, start)} A${outer},${outer} 0 ${large},1 ${point(outer, end)}`
        + ` L${point(inner, end)} A${inner},${inner} 0 ${large},0 ${point(inner, start)} Z`
      const ink = attribute(color)
      body += `<path d="${path}" fill="${ink}" stroke="${ink}" stroke-width="${corner * 2}" stroke-linejoin="round"/>`
    }
  }
  for (const label of summaryDonutLabels(groups)) {
    const points = label.points.map(p => `${p.x},${p.y}`).join(' ')
    body += `<polyline points="${points}" fill="none" stroke="${attribute(label.color)}" stroke-width="1"/>`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="176" height="176" viewBox="0 0 176 176">${body}</svg>`
}

// 纯数据计算，不依赖浏览器；与后端时迹的闭区间分钟约定一致。
export function durationLabel(minutes) {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return (
    (hours > 0 ? hours + 'h' : '') + (rest > 0 || hours === 0 ? rest + 'm' : '')
  )
}
export function clockLabel(minutes) {
  return (
    String(Math.floor(minutes / 60)).padStart(2, '0') +
    ':' +
    String(minutes % 60).padStart(2, '0')
  )
}
export function timeSummary(categories, records) {
  const groups = []
  let total = 0
  const recent = [...records]
    .sort((a, b) => b.startMinute - a.startMinute)
    .map((record) => {
      const category = categories.find((item) => item.id === record.categoryId)
      const parent = categories.find((item) => item.id === category?.parentId)
      const root = parent || category
      const duration = Math.max(0, record.endMinute - record.startMinute + 1)
      const key = root?.id || record.categoryId
      let group = groups.find((item) => item.id === key)
      if (!group) {
        group = {
          id: key,
          name: root?.name || '未分类',
          color: root?.color || '#94a3b8',
          minutes: 0,
        }
        groups.push(group)
      }
      group.minutes += duration
      total += duration
      return {
        ...record,
        color: category?.color || '#94a3b8',
        name:
          (parent ? parent.name + ' / ' : '') + (category?.name || '未分类'),
        icon: category?.icon || 'lucide:tag',
        startLabel: clockLabel(record.startMinute),
        durationLabel: durationLabel(duration),
        label: clockLabel(record.startMinute) + '  ' + durationLabel(duration),
      }
    })
  groups.sort((a, b) => b.minutes - a.minutes)
  const segments = []
  for (let index = 0; index < 120 && total > 0; index++) {
    const point = ((index + 0.5) / 120) * total
    let end = 0
    const group = groups.find((item) => {
      end += item.minutes
      return point <= end
    })
    segments.push({
      transform: 'rotate(' + index * 3 + 'deg)',
      backgroundColor: group?.color || '#94a3b8',
    })
  }
  return {
    total: durationLabel(total),
    groups,
    segments,
    recent,
    timeline: recent.map((item) => ({
      id: item.id,
      top: (item.startMinute / 1440) * 100 + '%',
      height: ((item.endMinute - item.startMinute + 1) / 1440) * 100 + '%',
      backgroundColor: item.color,
    })),
  }
}
// 与 Web 一致，小于 30 分钟只保留扇区；最多标注六个主要分类。
function visibleDonutGroups(groups) {
  return [...groups].filter(group => group.minutes >= 30)
    .sort((a, b) => b.minutes - a.minutes).slice(0, 6)
}
// 176px 图面，左右各为两行标注预留 32px 宽度。
const ringRadius = 54
const labelLimit = 88 - 32
const labelRadius = 66
const labelHeight = 28
// 手机卡片内容区高 172px，176px 画布上下各有 2px 不可见。
const labelEdge = (176 - 172) / 2
// 保留扇区顺序和占比，只调整整个圆环朝向，让标签尽量均分且减少同侧拥挤。
// 返回相对十二点方向的旋转角；圆环与标签必须共用。
export function summaryDonutRotation(groups) {
  const total = groups.reduce((sum, group) => sum + group.minutes, 0)
  const visible = visibleDonutGroups(groups)
  if (total <= 0 || visible.length < 2) return 0
  let elapsed = 0
  const angles = groups.map(group => {
    const angle = ((elapsed + group.minutes / 2) / total) * Math.PI * 2
    elapsed += group.minutes
    return { id: group.id, angle }
  }).filter(group => visible.some(item => item.id === group.id))
  let bestRotation = 0
  let bestScore = Infinity
  // 3° 精度足以平衡 176px 图表；相同布局优先选择最小旋转。
  for (let step = -60; step <= 60; step++) {
    const rotation = step * Math.PI / 60
    const sides = [[], []]
    let crowding = 0
    for (const { angle } of angles) {
      const y = Math.cos(angle + rotation) * labelRadius
      sides[Math.sin(angle + rotation) >= 0 ? 1 : 0].push(88 - y)
      // 水平直径两端只剩 2px，尽量把标注移到能容纳短引导线的位置。
      crowding += Math.pow(Math.max(0, 32 - Math.abs(y)), 2)
    }
    for (const side of sides) {
      side.sort((a, b) => a - b)
      for (let index = 1; index < side.length; index++) {
        crowding += Math.pow(Math.max(0, labelHeight - (side[index] - side[index - 1])), 2)
      }
    }
    const score = Math.abs(sides[0].length - sides[1].length) * 10000
      + crowding + Math.abs(rotation) / Math.PI
    if (score < bestScore) { bestScore = score; bestRotation = rotation }
  }
  return bestRotation
}
// 以圆心为原点在右半边计算，再镜像到标签所在的一侧。
function donutAnnotation(label) {
  const side = label.right ? 'right' : 'left'
  const direction = label.right ? 1 : -1
  const startX = Math.abs(label.x - 88)
  const startY = label.y - 88
  const endY = label.labelY - 88
  // 上下方的标签沿半径 70 的圆弧内收，缩短引导线，末端与文字留出间隙。
  const y = Math.min(labelRadius, Math.abs(endY))
  const textX = Math.min(labelLimit, Math.max(startX + 4, Math.sqrt(70 * 70 - y * y)))
  const gap = Math.hypot(textX - 3, endY) > ringRadius + 1 ? 3 : 1
  const endX = Math.max(startX + 1, textX - gap)
  let bendX = startX + Math.min(8, (endX - startX) / 2)
  let bendY = endY
  // 默认斜出再水平收尾。若避让后首段指向环内，取起止方向的切线交点并稍向外移。
  if (startX * (bendX - startX) + startY * (endY - startY) < 0) {
    const scale = ringRadius / Math.hypot(endX, endY)
    const divisor = 1 + (startX * endX + startY * endY) * scale / (ringRadius * ringRadius)
    bendX = Math.min(endX, (startX + endX * scale) / divisor + 1)
    bendY = (startY + endY * scale) / divisor + Math.sign(startY) * 2
  }
  return {
    id: label.id, name: label.name, duration: durationLabel(label.minutes), side, color: label.color,
    position: { top: (label.labelY - labelHeight / 2) + 'px', [side]: (labelLimit - textX) + 'px' },
    points: [
      { x: label.x, y: label.y },
      { x: 88 + direction * bendX, y: 88 + bendY },
      { x: 88 + direction * endX, y: label.labelY },
    ],
  }
}
// 与圆环扇区使用同一顺序与旋转角；每侧分别避让。
export function summaryDonutLabels(groups) {
  const total = groups.reduce((sum, group) => sum + group.minutes, 0)
  if (total <= 0) return []
  const visible = visibleDonutGroups(groups)
  const rotation = summaryDonutRotation(groups)
  let elapsed = 0
  const labels = groups.map(group => {
    const angle = ((elapsed + group.minutes / 2) / total) * Math.PI * 2 + rotation
    elapsed += group.minutes
    const right = Math.sin(angle) >= 0
    return { ...group, right, x: 88 + Math.sin(angle) * ringRadius,
      y: 88 - Math.cos(angle) * ringRadius, labelY: 88 - Math.cos(angle) * labelRadius }
  }).filter(group => visible.some(item => item.id === group.id))
  for (const right of [false, true]) {
    const side = labels.filter(label => label.right === right).sort((a, b) => a.labelY - b.labelY)
    // 相邻标注先均分重叠区域，同时为后面的标注预留高度。
    let top = labelEdge + labelHeight / 2
    side.forEach((label, index) => {
      const next = side[index + 1]
      const overlap = next ? Math.max(0, label.labelY + labelHeight - next.labelY) : 0
      const bottom = 176 - labelEdge - labelHeight / 2 - (side.length - index - 1) * labelHeight
      label.labelY = Math.max(top, Math.min(bottom, label.labelY - overlap / 2))
      top = label.labelY + labelHeight
    })
  }
  return labels.map(donutAnnotation)
}

// 上方标注更突出时，圆心与含标注的图形中心各占一半权重，避免圆环本身落得太低。
export function summaryDonutOffset(labels) {
  let above = ringRadius
  let below = ringRadius
  for (const label of labels) {
    const y = label.points[2].y - 88
    above = Math.max(above, labelHeight / 2 - y)
    below = Math.max(below, labelHeight / 2 + y)
  }
  return Math.max(0, Math.round((above - below) / 4))
}

export function webLink(path) {
  if (typeof path !== 'string') return ''
  if (path.startsWith('/') && !path.startsWith('//'))
    return 'https://aiolife.top/#' + path
  if (/^https:\/\//i.test(path)) return path
  return ''
}

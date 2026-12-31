import spacing from '../../../styles/spacing.json'

// 封面 2:3、书架列宽是图像容纳约束；普通留白和排版来自公共配置。
export function wereadShelfWidth(viewportWidth: number) {
  const availableWidth = Math.max(0, viewportWidth - spacing.card * 2)
  const minColumnWidth = 112
  // 列间距与卡片右内边距相同，下一列从视口边缘开始，不露出窄边。
  const visibleColumns = Math.max(3, Math.floor((availableWidth + spacing.card) / (minColumnWidth + spacing.card)))
  const columnWidth = Math.max(0, (availableWidth - spacing.card * (visibleColumns - 1)) / visibleColumns)
  return { visibleColumns, columnWidth }
}
const minCoverHeight = 124
const maxCoverHeight = 180
const cardInset = spacing.controlMin + spacing.card + spacing.hairline * 2

// 本月左侧保留书架内边距，右侧贴到视口左沿时恰好完全收起。
// 只在这两条边之间就近吸附，越过右侧后本周和书封自由滚动。
export function wereadMonthSnapTarget(left: number, monthEnd: number): number | null {
  if (left < spacing.hairline || left > monthEnd - spacing.hairline) return null
  return left < monthEnd / 2 ? 0 : monthEnd
}

// 按实际经过的时间插值，起止速度为零，后半段逐渐减速且不越过边缘。
export function wereadMonthSnapProgress(elapsedMs: number) {
  const t = Math.max(0, Math.min(1, elapsedMs / 380))
  return t * t * (3 - 2 * t)
}

// 滑到起点时两块摘要都要完整，桌面三列时卡片可能比手机更窄。
function previewSize(viewportWidth: number, grid: boolean) {
  const usable = Math.max(258, viewportWidth - spacing.card * 3)
  // 多列网格内宽可能有小数，向上取整避免起点右边漏出一像素书封。
  const halfWidth = Math.ceil(usable / 2)
  if (grid) {
    // 多列时保持封面比例与卡片高度，默认视口至少能放下一本完整的书。
    const coverWidth = Math.min(112, Math.max(88, usable - 156))
    return { width: Math.min(180, halfWidth), height: coverWidth * 1.5 }
  }
  const width = Math.min(halfWidth, Math.max(144, Math.round(viewportWidth * 0.38)), 156)
  return { width, height: Math.max(108, Math.round(width / 1.3)) }
}

export function wereadShelfLayout(height: number | undefined, maxHeight: number, withStats = false, viewportWidth = 0) {
  const preview = previewSize(viewportWidth || 364, !!height)
  const preferredHeight = height || (withStats ? preview.height : minCoverHeight) + cardInset
  const bodyHeight = Math.max(0, Math.min(preferredHeight, maxHeight) - cardInset)
  const rows = Math.max(1, Math.floor((bodyHeight + spacing.section) / (minCoverHeight + spacing.section)))
  const itemHeight = (bodyHeight - spacing.section * (rows - 1)) / rows
  const coverHeight = Math.min(withStats ? preview.height : maxCoverHeight, itemHeight)
  return { bodyHeight, rows, itemHeight, previewWidth: preview.width, coverHeight, coverWidth: coverHeight * 2 / 3 }
}

// 微信读书、阅读与观影共用实际封面尺寸。独立书架还要给列内的左右留白留出空间。
export function wereadShelfMetrics(height: number | undefined, maxHeight: number, withStats: boolean, viewportWidth: number) {
  const layout = wereadShelfLayout(height, maxHeight, withStats, viewportWidth)
  if (withStats) {
    return { ...layout, columnWidth: layout.coverWidth, visibleColumns: Math.ceil((viewportWidth || 360) / layout.coverWidth) }
  }
  const columns = wereadShelfWidth(viewportWidth || 300)
  const coverWidth = Math.min(layout.coverWidth, Math.max(0, columns.columnWidth - spacing.detail * 2))
  return { ...layout, ...columns, coverWidth, coverHeight: coverWidth * 3 / 2 }
}

export function wereadShelfColumns<T>(books: T[], rows: number): T[][] {
  const columns: T[][] = []
  for (let index = 0; index < books.length; index += rows) columns.push(books.slice(index, index + rows))
  return columns
}

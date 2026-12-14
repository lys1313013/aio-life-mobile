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

// 窄屏向右滑到起点时，月、周两块摘要都要完整。宽屏手机让出部分下一本封面。
function previewSize(viewportWidth: number, grid: boolean) {
  const usable = Math.max(258, viewportWidth - spacing.card * 3)
  if (grid) {
    // 多列下保持整张卡片与同行等高。窄列刚好放下一块摘要与一本完整的书。
    const coverWidth = Math.min(112, Math.max(88, usable - 156))
    return { width: Math.min(180, Math.ceil(usable - coverWidth)), height: coverWidth * 1.5 }
  }
  const width = Math.min(Math.floor(usable / 2), Math.max(144, Math.round(viewportWidth * 0.38)), 156)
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

export function wereadShelfColumns<T>(books: T[], rows: number): T[][] {
  const columns: T[][] = []
  for (let index = 0; index < books.length; index += rows) columns.push(books.slice(index, index + rows))
  return columns
}

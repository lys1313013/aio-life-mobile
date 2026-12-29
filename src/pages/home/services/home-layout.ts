import spacing from '../../../styles/spacing.json'

// 仅决定时迹首屏容量，全部明细仍可滚动查看。
export const timeCardRows = 5
export type GoodsShelfLayout = { columns: number; compact: boolean; height: number }

export type TimeCardLayout = {
  recordsStyle: { width: string; marginLeft: string }
  durationStyle: { width: string; marginLeft: string }
  iconStyle: { marginRight: string }
  donutScale: number
  compact: boolean
}

function timeCardLayout(cardWidth: number, wide: boolean, today: boolean): TimeCardLayout {
  // 对齐 DashboardAction 的加号。今天有时长时用胶囊内边距，历史日期的加号在按钮内居中。
  const iconSize = 14
  const iconInset = today ? spacing.inline : (spacing.controlMin - iconSize) / 2
  const durationWidth = wide ? 44 : 40
  const recordsWidth = (wide ? 80 : 74) + durationWidth + spacing.detail * 2 + iconSize + iconInset
  const chartSpace = cardWidth - recordsWidth - spacing.inline
  const donutScale = Math.max(0, Math.min(1, chartSpace / 176))
  // 图表两侧均分两份余量，另一份优先拉开起止时间与时长，图标列始终固定。
  const extra = Math.max(0, (chartSpace - 176) / 3)
  const columnSpace = Math.min(extra, spacing.inline * 2)
  return {
    recordsStyle: {
      width: (recordsWidth + columnSpace) + 'px',
      marginLeft: (spacing.inline + extra - columnSpace) + 'px',
    },
    durationStyle: { width: durationWidth + 'px', marginLeft: (spacing.detail + columnSpace) + 'px' },
    iconStyle: { marginRight: iconInset + 'px' },
    donutScale,
    compact: donutScale < 0.85,
  }
}

// 与首页现有响应式断点一致；App 不支持 CSS @media，直接使用窗口宽度计算。
export function homeLayout(width: number) {
  // 抬头原图 400 × 104，宽屏只延伸左边的纯色底，避免图片拉长或挤出首屏。
  const contentWidth = Math.min(width, spacing.contentMax) - 2 * spacing.page
  const sceneWidth = Math.min(contentWidth, 520)
  const sceneHeight = Math.round(sceneWidth * 104 / 400)
  const stackedOverview = width < 360
  const sectionColumns = width >= 1200 ? 3 : width >= 768 ? 2 : 1
  const cardHeightLimit = width >= 1024 ? 280 : width >= 640 ? 250 : 240
  const sectionInset = spacing.controlMin + spacing.card + spacing.hairline * 2
  // 根据首页网格分配后的卡片内宽排列时迹、设备和衣物，宽屏多列时不能直接用屏幕宽度。
  const gridWidth = contentWidth + 2 * spacing.detail
  const cardViewportWidth = gridWidth / sectionColumns - 2 * (spacing.detail + spacing.hairline)
  const cardWidth = cardViewportWidth - 2 * spacing.card
  const timeCard = {
    today: timeCardLayout(cardWidth, width >= 1400, true),
    history: timeCardLayout(cardWidth, width >= 1400, false),
  }
  const columns = cardWidth >= 440 ? 4 : 3
  const tileWidth = (cardWidth - (columns - 1) * spacing.inline) / columns
  // 单列接近方形，多列与同排卡片等高。骨架和微信首屏估算沿用同一尺寸。
  const goodsShelf: GoodsShelfLayout = {
    columns,
    compact: tileWidth < 98,
    height: sectionColumns > 1 ? cardHeightLimit - sectionInset - spacing.inline
      : Math.round(Math.min(144, Math.max(96, tileWidth))),
  }
  return {
    sceneWidth, sceneHeight, stackedOverview,
    overviewColumns: width >= 1200 ? 5 : width >= 768 ? 4 : 2,
    sectionColumns,
    sectionInset,
    cardHeightLimit,
    timeCard,
    goodsShelf,
    cardViewportWidth,
    overviewHeight: width >= 1200 || stackedOverview ? 94 : width <= 480 ? 82 : 88,
  }
}

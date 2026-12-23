import typography from '../../../styles/typography.json'
import spacing from '../../../styles/spacing.json'

// 仅决定时迹首屏容量，全部明细仍可滚动查看。
export const timeCardRows = 5
export type GoodsShelfLayout = { columns: number; compact: boolean; height: number }

// 让 0 和 24 的文字中心对齐首行和末行。
export function timeAxisHeight(height: number) {
  return height - height / timeCardRows + typography.roles['chart-label'].lineHeight
}

// 与首页现有响应式断点一致；App 不支持 CSS @media，直接使用窗口宽度计算。
export function homeLayout(width: number) {
  const stackedOverview = width < 360
  const sectionColumns = width >= 1200 ? 3 : width >= 768 ? 2 : 1
  const cardHeightLimit = width >= 1024 ? 280 : width >= 640 ? 250 : 240
  const sectionInset = spacing.controlMin + spacing.card + spacing.hairline * 2
  // 根据首页网格分配后的卡片内宽排列设备和衣物，宽屏多列时不能直接用屏幕宽度。
  const gridWidth = Math.min(width, spacing.contentMax) - 2 * (spacing.page - spacing.detail)
  const shelfWidth = gridWidth / sectionColumns - 2 * (spacing.detail + spacing.hairline + spacing.card)
  const columns = shelfWidth >= 440 ? 4 : 3
  const tileWidth = (shelfWidth - (columns - 1) * spacing.inline) / columns
  // 单列接近方形，多列与同排卡片等高。骨架和微信首屏估算沿用同一尺寸。
  const goodsShelf: GoodsShelfLayout = {
    columns,
    compact: tileWidth < 98,
    height: sectionColumns > 1 ? cardHeightLimit - sectionInset - spacing.inline
      : Math.round(Math.min(144, Math.max(96, tileWidth))),
  }
  return {
    stackedOverview,
    overviewColumns: width >= 1200 ? 5 : width >= 768 ? 4 : 2,
    sectionColumns,
    sectionInset,
    cardHeightLimit,
    goodsShelf,
    overviewHeight: width >= 1200 || stackedOverview ? 94 : width <= 480 ? 82 : 88,
  }
}

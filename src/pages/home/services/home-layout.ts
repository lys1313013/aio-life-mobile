import typography from '../../../styles/typography.json'

// 仅决定时迹首屏容量，全部明细仍可滚动查看。
export const timeCardRows = 5

// 让 0 和 24 的文字中心对齐首行和末行。
export function timeAxisHeight(height: number) {
  return height - height / timeCardRows + typography.roles['chart-label'].lineHeight
}

// 与首页现有响应式断点一致；App 不支持 CSS @media，直接使用窗口宽度计算。
export function homeLayout(width: number) {
  const stackedOverview = width < 360
  return {
    stackedOverview,
    overviewColumns: width >= 1200 ? 5 : width >= 768 ? 4 : 2,
    sectionColumns: width >= 1200 ? 3 : width >= 768 ? 2 : 1,
    overviewHeight: width >= 1200 || stackedOverview ? 94 : width <= 480 ? 82 : 88,
  }
}

import spacing from '../../styles/spacing.json'
import type typography from '../../styles/typography.json'
import type { Scene } from './report.ts'

// 所有场景共用一套窗口尺寸。骨架和首次测量前按封面的两行正文预排。
export function reportViewport(width: number, height: number, wide: boolean, safeBottom: number, roles: typeof typography.roles, header = 0) {
  const body = Math.max(1, height - safeBottom - spacing.controlMin - spacing.page)
  const compact = body < 560
  const padding = compact ? spacing.inline : spacing.section
  const headline = compact
    ? spacing.detail + roles.display.lineHeight + spacing.inline
    : spacing.inline + roles['display-wide'].lineHeight + spacing.modal
  const coverCopy = 2 * padding + roles['label-strong'].lineHeight + headline + 2 * roles.prose.lineHeight + spacing.detail
  return { width, height, wide, safeBottom, header, body, compact, coverCopy }
}

export type ReportViewport = ReturnType<typeof reportViewport>

export function sceneLayout(scene: Scene, viewport: ReportViewport, copy = 0) {
  const { width, height, wide, header, body, compact, coverCopy } = viewport
  if (wide) return { body, compact, top: header, artWidth: Math.round(width * 0.56), artHeight: height }
  // 从页底往上排，插画铺满余下空间。极短屏先收掉间距，再允许长正文滚动。
  const available = body - (copy || coverCopy)
  const minimum = Math.round(Math.min(width * 0.46, body * 0.20))
  const top = Math.max(header, minimum, available - (compact ? spacing.inline : spacing.modal))
  const mist = Math.round(Math.min(top * 0.32, body * (scene === 'bike' ? 0.08 : 0.12)))
  return { body, compact, top, artWidth: width, artHeight: top + mist }
}

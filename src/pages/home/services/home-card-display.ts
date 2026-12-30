import type { WatchedTask, OverviewCard } from '../../../services/dashboard.ts'
import spacing from '../../../styles/spacing.json'
import typography from '../../../styles/typography.json'

export function taskTimeRange(task: WatchedTask) {
  const date = (value?: string | null) => value ? value.slice(5).split('-').map(Number).join('/') : ''
  const clock = [task.startTime, task.endTime].filter(Boolean).map(value => value!.slice(11, 16)).join(' - ')
  return [date(task.plannedDate), clock, task.dueDate ? '截止 ' + date(task.dueDate) : ''].filter(Boolean).join(' ')
}
export function needsShanbayKey(item: OverviewCard) {
  return item.type === 'SHANBAY' && !!item.error && item.error.includes('扇贝 API Key')
}
export function weekday(date: string) {
  return (
    ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][
      new Date(date + 'T12:00:00').getDay()
    ] || ''
  )
}
export function shortDate(date: string) {
  return date ? date.slice(5, 16).replace('T', ' ') : ''
}
export function trendPosition(viewportWidth: number, pointCount: number, touch: { x: number; y: number }, safeTop: number) {
  // 浮层挂在滚动区外，优先放在指尖上方，首行靠近屏幕顶部时改放下方。
  const width = Math.min(viewportWidth - spacing.page * 2,
    pointCount * (spacing.controlMin + spacing.inline) + spacing.inline * 2)
  const right = Math.max(spacing.page, Math.min(viewportWidth - width - spacing.page,
    viewportWidth - touch.x - spacing.compactRowMin))
  const height = typography.roles.badge.lineHeight + typography.roles['body-strong'].lineHeight + spacing.inline * 2
  const above = touch.y - spacing.controlMin - height
  const top = above >= safeTop + spacing.page ? above : touch.y + spacing.controlMin
  return { top: top + 'px', right: right + 'px', width: width + 'px' }
}

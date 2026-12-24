export function goalAchieved(item) {
  const current = Number(item.currentValue), target = Number(item.targetValue)
  return item.currentValue != null && target > 0 && (item.targetOperator === 'gt' ? current > target : current >= target)
}
export function goalDisplayStatus(item) {
  if (item.cycleRule && item.cycleState === 'future') return 'not_started'
  if (item.cycleRule && item.status === 'completed') return item.status
  if ((!item.cycleRule && item.progressMode !== 'graphql' && item.progressMode !== 'view') || !item.progressCheckedAt || item.status === 'on_hold') return item.status
  return goalAchieved(item) ? 'completed' : 'in_progress'
}
export function goalProgressPercent(item) {
  if (!(item.targetValue > 0)) return item.status === 'completed' ? 100 : 0
  const percent = Math.max(0, Math.min(100, Math.round((item.currentValue ?? 0) / item.targetValue * 100)))
  return (item.cycleRule || item.progressMode === 'view' || item.targetOperator === 'gt') && !goalAchieved(item) ? Math.min(99, percent) : percent
}
export async function refreshGoalRows(rows, fetch, isCurrent = () => true) {
  const automatic = rows.filter(row => row.progressMode === 'graphql')
  const updates = new Map()
  for (let offset = 0; offset < automatic.length; offset += 10) {
    if (!isCurrent()) { const error = new Error('页面或登录状态已变化'); error.name = 'PageInactiveError'; throw error }
    const batch = automatic.slice(offset, offset + 10)
    try {
      const updated = await fetch('/goals/progress/refresh', 'POST', { ids: batch.map(row => row.id) })
      for (const row of updated) updates.set(row.id, row)
    } catch (error) {
      if (['StaleSessionError', 'PageInactiveError', 'RequestCancelledError'].includes(error.name)) throw error
      for (const row of batch) updates.set(row.id, { ...row, progressError: error.message || '进度更新失败，请重试' })
    }
  }
  if (!isCurrent()) { const error = new Error('页面或登录状态已变化'); error.name = 'PageInactiveError'; throw error }
  return rows.map(row => updates.get(row.id) || row)
}

export function cycleSummary(row) {
  if (!row.cycleRule) return ''
  if (row.progressError) return row.progressError
  if (row.cycleState === 'future') return '尚未开始'
  if (row.cycleState === 'skipped') return '本期无需执行'
  if (row.cycleState === 'paused') return '已暂停'
  const mode = row.cycleRule.mode
  const unit = mode === 'rate' ? '%' : mode === 'days' ? ' 天' : row.cycleRule.conditions.length > 1 ? ' 项' : row.conditionUnits?.[0] || ''
  const current = row.currentValue == null ? '—' : row.currentValue + (mode === 'rate' ? '%' : '')
  const value = current + ' / ' + row.targetValue + unit
  return mode === 'rate' ? value + ' · ' + row.achievedDays + '/' + row.eligibleDays + ' 天' : value
}

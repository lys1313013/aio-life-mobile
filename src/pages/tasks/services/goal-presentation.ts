import type { GoalDayVO, GoalVO } from '../../../services/api-payload.ts'
import { calendarDate } from '../../../services/calendar.ts'
import { cycleSummary, goalDisplayStatus, goalProgressPercent } from '../../../services/goal-progress.ts'
import { goalTypes, statuses, statusLabels } from '../../../services/records/contracts.ts'
import { cycleUnits } from './goal-cycle.ts'

export function goalDates(row: GoalVO, year = String(new Date().getFullYear())) {
  const start = row.periodStart || row.startDate?.slice(0, 10) || ''
  const end = row.periodEnd || row.endDate?.slice(0, 10) || ''
  if (!start && !end) return '无期限'
  if (start === end) return start
  const sameYear = start && end && start.slice(0, 4) === end.slice(0, 4)
  const short = sameYear && (row.type || 0) < 6 && start.startsWith(year)
  return (short ? start.slice(5) : start || '—') + ' ~ ' + (sameYear ? end.slice(5) : end || '—')
}

function todayProgress(row: GoalVO) {
  const rule = row.cycleRule
  const values = row.todayValues
  if (!rule || rule.mode === 'total' || !values?.length || row.progressError) return ''
  if (values.length === 1) return '今日 ' + values[0] + ' / ' + rule.conditions?.[0].value + (row.conditionUnits?.[0] || '')
  const matches = values.filter((value, i) => Number(value) >= Number(rule.conditions?.[i].value)).length
  return '今日已达 ' + matches + ' 项，需 ' + rule.required + ' 项'
}

export function goalTile(item: GoalVO) {
  const rule = item.cycleRule
  const status = goalDisplayStatus(item)
  const automatic = rule || item.viewMeasure || item.progressMode === 'graphql'
  const hasValue = item.currentValue != null
  const type = (item.type || 1) - 1
  const period = rule ? '每' + (rule.interval > 1 ? rule.interval : '') + cycleUnits[type] : goalTypes[type]
  let state = statusLabels[statuses.indexOf(status)]
  if (rule && item.status !== 'completed') {
    if (item.cycleState === 'ended') state = '已结束'
    else if (item.cycleState === 'skipped') state = '跳过'
    else if (item.cycleState === 'paused') state = '已暂停'
    else if (status === 'completed') state = '本期达标'
  }
  if (item.progressError && !hasValue) state = '统计失败'
  let value = ''
  if (rule && !item.progressError) value = cycleSummary(item)
  else if (hasValue && Number(item.targetValue) > 0) {
    value = item.currentValue + (item.targetOperator === 'gt' ? ' · 目标 ＞ ' : ' / ') + item.targetValue
  }
  return {
    item, period, status, state, value, dates: goalDates(item), today: todayProgress(item),
    percent: (automatic && !hasValue) ? null : goalProgressPercent(item),
  }
}

export function adjacentDate(value: string, offset: number) {
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day + offset)
  return calendarDate(date.getFullYear(), date.getMonth() + 1, date.getDate())
}

// 非有效日也可以查看该期。超过最后一个有效日时从结尾展示，避免跳回月初。
export function visibleGoalDays(days: GoalDayVO[], date: string, limit = 5) {
  const next = days.findIndex(day => !!day.date && day.date >= date)
  const center = next === -1 ? days.length - 1 : next
  const start = Math.max(0, Math.min(days.length - limit, center - Math.floor(limit / 2)))
  return days.slice(start, start + limit)
}

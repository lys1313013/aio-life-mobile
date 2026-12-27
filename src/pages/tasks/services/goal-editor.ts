import type { GoalCycleReq, GoalVO, StatisticMeasureReq, StatisticViewVO } from '../../../services/api-payload.ts'
import { goalDateRange, tagsText } from '../../../services/records/contracts.ts'
import { cyclePayload, newCycle, newMeasure, singleViewPayload, startOfCycle } from './goal-cycle.ts'
import type { VariableValue } from './goal-query-variables.ts'
import { writeVariableValues } from './goal-query-variables.ts'

export const targetComparisons = [
  { id: 'gte', name: '达到目标值（≥）' },
  { id: 'gt', name: '超过目标值（＞）' },
]
export const progressSources = [
  { id: 'manual', label: '手动填写' },
  { id: 'view', label: '自动统计' },
  { id: 'graphql', label: 'GraphQL 查询' },
]
export const cycleSources = [{ id: 'manual', label: '手动记录' }, progressSources[1]]

export function goalForm(item?: GoalVO | null, pinned = false) {
  return {
    id: item?.id,
    title: item?.title ?? '',
    isPinned: item ? (item.isPinned === 1 ? 1 : 0) : Number(pinned),
    type: item?.type ?? 1,
    status: item?.status ?? 'in_progress',
    description: item?.description ?? '',
    tags: tagsText(item?.tags),
    progressMode: item?.progressMode ?? 'manual',
    progressQuery: item?.progressQuery ?? '',
    progressVariables: item?.progressVariables ?? '{}',
    progressVariableBindings: item?.progressVariableBindings ?? '{}',
    progressValuePath: item?.progressValuePath ?? '',
    targetOperator: item?.targetOperator ?? 'gte',
    currentValue: item?.currentValue ?? '',
    targetValue: item?.targetValue ?? '',
    startDate: item?.startDate ?? null,
    endDate: item?.endDate ?? null,
    viewMeasure: item?.viewMeasure ? JSON.parse(JSON.stringify(item.viewMeasure)) as StatisticMeasureReq : null,
    cycleRule: item?.cycleRule ? JSON.parse(JSON.stringify(item.cycleRule)) as GoalCycleReq : null,
  }
}

export type GoalForm = ReturnType<typeof goalForm>
// 只向服务端发送当前进度来源的字段，保留在编辑器中的其他草稿不参与本次提交。
export function goalSourcePayload(row: GoalForm, variables: Record<string, VariableValue>, views: StatisticViewVO[] = []) {
  if (row.cycleRule) return cyclePayload(row, views)
  if (row.progressMode === 'view') return singleViewPayload(row)
  const { viewMeasure, cycleRule, progressQuery, progressVariables, progressVariableBindings, progressValuePath, ...common } = row
  if (row.progressMode === 'manual') return common
  return { ...common, progressQuery, progressValuePath, ...writeVariableValues(progressQuery, variables) }
}

type CycleOptions = Pick<GoalCycleReq, 'conditions' | 'required'>
function schedule(row: GoalForm) {
  const { type, progressMode, targetOperator, targetValue, startDate, endDate, cycleRule } = row
  return { type, progressMode, targetOperator, targetValue, startDate, endDate, cycleRule }
}

// 仅保留本次编辑中的分支草稿。标题、状态、标签等公共资料始终使用当前输入。
export function goalDrafts() {
  let single: ReturnType<typeof schedule> | undefined
  let cycle: ReturnType<typeof schedule> | undefined
  let customStart = false
  const bySource: Record<string, CycleOptions> = {}
  const byScope: Record<string, number[]> = {}
  const byMode: Record<string, string | number> = {}

  function toggleCycle(row: GoalForm, enabled: boolean) {
    if (enabled === !!row.cycleRule) return
    if (!enabled) {
      if (!single) return
      cycle = schedule(row)
      Object.assign(row, single)
      return
    }
    single = schedule(row)
    if (cycle) {
      Object.assign(row, cycle)
      return
    }
    row.cycleRule = newCycle(row.targetValue)
    if (row.progressMode === 'view') {
      row.cycleRule.conditions[0].measure = JSON.parse(JSON.stringify(row.viewMeasure))
    } else row.progressMode = 'manual'
    if (row.type > 6) row.type = 1
    row.startDate = startOfCycle(row.type)
    row.endDate = null
    row.targetOperator = 'gte'
  }

  function chooseSource(row: GoalForm, mode: string) {
    if (mode === row.progressMode) return
    const rule = row.cycleRule
    if (rule) {
      bySource[row.progressMode] = { conditions: rule.conditions, required: rule.required }
      const value = rule.conditions[0].value
      const first = mode === 'view' ? { value, measure: newMeasure() } : { value }
      Object.assign(rule, bySource[mode] || { conditions: [first], required: 1 })
    } else if (mode === 'view') {
      row.viewMeasure ??= newMeasure()
      if (!row.id && !row.startDate && !row.endDate) Object.assign(row, goalDateRange(row.type))
    }
    row.progressMode = mode
  }

  function chooseType(row: GoalForm, type: number) {
    if (row.type === type) return
    if (row.cycleRule) {
      if (!customStart && (!row.id || row.startDate === startOfCycle(row.type))) row.startDate = startOfCycle(type)
    } else Object.assign(row, goalDateRange(type))
    row.type = type
  }

  function chooseDate(row: GoalForm, key: 'startDate' | 'endDate', date: string) {
    const start = key === 'startDate'
    if (start && row.cycleRule) customStart = true
    if (!date) { row[key] = null; return }
    if (row[key]?.slice(0, 10) === date) return
    const time = row.cycleRule || row.progressMode === 'view' ? '' : row[key]?.slice(11)
    row[key] = date + ' ' + (time || (start ? '00:00:00' : '23:59:59'))
  }

  function chooseScope(rule: GoalCycleReq, scope: string) {
    if (rule.scope === scope) return
    byScope[rule.scope] = rule.dates
    rule.dates = byScope[scope] || []
    rule.scope = scope
  }

  function chooseMode(row: GoalForm, mode: string) {
    const rule = row.cycleRule
    if (!rule || rule.mode === mode) return
    byMode[rule.mode] = row.targetValue
    row.targetValue = byMode[mode] ?? (mode === 'rate' ? 90 : 1)
    rule.mode = mode
  }
  return { toggleCycle, chooseSource, chooseType, chooseDate, chooseScope, chooseMode }
}

import type {
  GoalCycleReq, StatisticFieldVO, StatisticFilterReq, StatisticMeasureReq, StatisticViewVO,
} from '../../../services/api-payload.ts'

export const cycleUnits = ['天', '周', '月', '季度', '半年', '年']
export const scopes = [
  { id: 'all', name: '全部日期' }, { id: 'work', name: '法定工作日（含补班）' },
  { id: 'rest', name: '休息日（含节假日）' }, { id: 'holiday', name: '节假日' },
  { id: 'weekdays', name: '指定星期' }, { id: 'monthdays', name: '每月指定日期' },
]
export const modes = [
  { id: 'total', name: '本期统计值' }, { id: 'days', name: '达标天数' }, { id: 'rate', name: '达标比例' },
]
export const functionNames: Record<string, string> = {
  sum: '求和', avg: '平均值', min: '最小值', max: '最大值', count: '计数', distinct: '去重计数',
}
export const comparisons = [
  { id: 'eq', name: '等于' }, { id: 'ne', name: '不等于' },
  { id: 'gte', name: '至少' }, { id: 'gt', name: '大于' }, { id: 'lte', name: '至多' }, { id: 'lt', name: '小于' },
]

export function startOfCycle(type: number, now = new Date()) {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (type === 2) day.setDate(day.getDate() - (day.getDay() + 6) % 7)
  if (type > 2) {
    day.setDate(1)
    day.setMonth(day.getMonth() - day.getMonth() % [1, 1, 1, 3, 6, 12][type - 1])
  }
  return day.getFullYear() + '-' + String(day.getMonth() + 1).padStart(2, '0') + '-' + String(day.getDate()).padStart(2, '0') + ' 00:00:00'
}

export function newCycle(value?: string | number | null): GoalCycleReq {
  return {
    interval: 1, scope: 'all', dates: [], excluded: [], mode: 'total', required: 1,
    conditions: [{ value: value || 1 }],
  }
}
export function choices(rows?: { code: string | null; name: string | null; parentId?: string }[] | null) {
  return (rows || []).map(row => ({ id: row.code!, name: row.name!, ...(row.parentId && { parentId: row.parentId }) }))
}
export function newMeasure(view?: StatisticViewVO): StatisticMeasureReq {
  const first = view?.fields?.find(f => f.functions?.length)
  return { view: view?.code || '', field: first?.code || '', function: first?.functions?.[0] || '', filters: [] }
}
export function measureUnit(views: StatisticViewVO[], measure?: StatisticMeasureReq | null) {
  if (!measure) return ''
  const field = views.find(v => v.code === measure.view)?.fields?.find(f => f.code === measure.field)
  if (!field) return ''
  if (measure.function === 'count' && measure.field !== 'records') return '条'
  return field.unit || (measure.function === 'distinct' ? '种' : '')
}
export function filterOperators(field?: StatisticFieldVO) {
  return field?.kind === 'number' ? comparisons : comparisons.slice(0, 2)
}
export function filterError(field: StatisticFieldVO | undefined, filter: StatisticFilterReq) {
  if (!field?.filterable || !filterOperators(field).some(item => item.id === filter.operator)) return '请重新选择筛选字段和比较方式'
  if (!filter.value.trim()) return '请填写筛选值'
  if (filter.value.length > 120) return '筛选值不能超过 120 个字符'
  if (field.kind === 'number' && !/^-?[0-9]{1,12}(\.[0-9]{1,2})?$/.test(filter.value)) return '筛选数值最多 12 位整数、2 位小数'
  return ''
}

function requireMeasure(measure?: StatisticMeasureReq | null) {
  if (!measure?.view || !measure.field || !measure.function) throw Error('请选择数据源、统计字段和统计方式')
  if (measure.filters.some(item => !item.value.trim())) throw Error('请补全筛选条件')
}

function withoutQuery(form) {
  const result = { ...form }
  for (const key of ['currentValue', 'progressQuery', 'progressVariables', 'progressVariableBindings', 'progressValuePath']) delete result[key]
  return result
}

function measureKey(measure: StatisticMeasureReq, views: StatisticViewVO[]) {
  const fields = views.find(view => view.code === measure.view)?.fields
  const filters = measure.filters.map(({ field, operator, value }) => {
    const numeric = fields?.find(item => item.code === field)?.kind === 'number'
    // 按字段类型处理，字典 ID 和文本即使只含数字也不能转为 number。
    const normalized = numeric && /^-?\d{1,12}(\.\d{1,2})?$/.test(value) ? String(Number(value)) : value
    return JSON.stringify([field, operator, normalized])
  })
  return JSON.stringify([measure.view, measure.field, measure.function, [...new Set(filters)].sort()])
}

export function cyclePayload(form, views: StatisticViewVO[] = []) {
  const rule: GoalCycleReq = JSON.parse(JSON.stringify(form.cycleRule))
  rule.interval = Number(rule.interval)
  rule.required = Number(rule.required)
  const limit = [365, 365, 120, 40, 20, 10][form.type - 1] ?? 365
  if (!Number.isInteger(rule.interval) || rule.interval < 1 || rule.interval > limit) throw Error('请填写 1 至 ' + limit + ' 的周期间隔')
  if (!form.startDate) throw Error('请选择生效日期')
  if (['weekdays', 'monthdays'].includes(rule.scope) && !rule.dates.length) throw Error('请选择有效日期')
  if (!Number.isInteger(rule.required) || rule.required < 1 || rule.required > rule.conditions.length) throw Error('请选择组合方式')
  if (rule.excluded.length > 366) throw Error('最多可排除 366 天')
  const measures = new Set<string>()
  for (const condition of rule.conditions) {
    if (form.progressMode === 'view') {
      requireMeasure(condition.measure)
      const key = measureKey(condition.measure!, views)
      if (measures.has(key)) throw Error('请勿重复添加同一指标')
      measures.add(key)
    }
    if (!/^[0-9]{1,12}(\.[0-9]{1,2})?$/.test(String(condition.value)) || !(Number(condition.value) > 0)) throw Error('单项要求须大于零，最多两位小数')
    condition.value = Number(condition.value)
  }
  const targetValue = rule.mode === 'total'
    ? (rule.conditions.length === 1 ? rule.conditions[0].value : rule.required)
    : Number(form.targetValue)
  if (!(Number(targetValue) > 0) || (rule.mode === 'days' && !Number.isInteger(targetValue)) || (rule.mode === 'rate' && Number(targetValue) > 100)) throw Error('请检查达标天数或达标比例')
  const result = withoutQuery(form)
  delete result.viewMeasure
  return { ...result, cycleRule: rule, targetValue, targetOperator: 'gte' }
}

export function singleViewPayload(form) {
  requireMeasure(form.viewMeasure)
  if (!form.startDate || !form.endDate) throw Error('请选择统计开始日期和结束日期')
  if (!(Number(form.targetValue) > 0)) throw Error('自动统计需要大于零的目标值')
  return withoutQuery(form)
}

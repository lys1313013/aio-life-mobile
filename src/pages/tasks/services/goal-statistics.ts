import { computed, inject, provide, reactive, ref, watch } from 'vue'
import { request } from '../../../services/api.ts'
import type { StatisticFieldVO, StatisticMeasureReq, StatisticOptionVO, StatisticViewVO } from '../../../services/api-payload.ts'
import { createRecordScope } from '../../../services/records/page-scope.ts'
import { choices, filterError } from './goal-cycle.ts'
import type { GoalForm } from './goal-editor.ts'

type Dictionary = {
  pending: boolean
  error: string
  options: ReturnType<typeof choices>
}
const key = 'goal-statistics'

// 统计视图和分类只在本次编辑内共用，切换条件不用重新加载，也不会沿用另一账号的选项。
export function provideGoalStatistics(form: () => GoalForm | null) {
  const views = ref<StatisticViewVO[]>([])
  const loading = ref(false)
  const error = ref('')
  const dictionaries = reactive(new Map<string, Dictionary>())
  const scope = createRecordScope(clear => { if (clear) reset() })
  const active = computed(() => form()?.progressMode === 'view')
  const measures = computed(() => {
    const row = form()
    if (!active.value || !row) return []
    return row.cycleRule ? row.cycleRule.conditions.map(c => c.measure) : [row.viewMeasure]
  })
  function reset() {
    dictionaries.clear()
    views.value = []
    error.value = ''
    loading.value = false
  }
  async function load() {
    if (loading.value) return
    loading.value = true
    error.value = ''
    try {
      views.value = await scope.wait(request<StatisticViewVO[]>('/statistics/views'))
    } catch (e) {
      if (e.name !== 'PageInactiveError') error.value = e.message || '数据源加载失败'
    } finally { loading.value = false }
  }
  watch(active, enabled => {
    if (enabled && !views.value.length) void load()
  }, { immediate: true })

  function dictionary(view: string, field: string) {
    return dictionaries.get(view + ':' + field)
  }
  async function loadDictionary(view: string, field?: StatisticFieldVO, retry = false) {
    if (!field?.dictionary || !field.code) return
    const code = field.code
    const existing = dictionary(view, code)
    if (existing && (!retry || existing.pending)) return
    const data = reactive<Dictionary>({ pending: true, options: [], error: '' })
    dictionaries.set(view + ':' + code, data)
    try {
      const path = '/statistics/views/' + view + '/options'
      const rows = choices(await scope.wait(request<StatisticOptionVO[]>(path, 'GET', { field: code })))
      if (field.dictionary === 'exercise_type') {
        // 统计接口返回完整路径。只移除已知父级前缀，项目名本身可以包含斜杠。
        const names = new Map(rows.map(row => [row.id, row.name]))
        data.options = rows.map(row => {
          const parent = row.parentId && names.get(row.parentId)
          const prefix = parent ? parent + ' / ' : ''
          return prefix && row.name.startsWith(prefix)
            ? { ...row, path: row.name, name: row.name.slice(prefix.length) }
            : row
        })
      } else {
        data.options = rows
      }
    } catch (e) {
      if (e.name !== 'PageInactiveError') data.error = e.message || '分类加载失败'
    } finally { data.pending = false }
  }
  function options(view: string, field?: StatisticFieldVO) {
    return field?.dictionary ? dictionary(view, field.code!)?.options || [] : choices(field?.options)
  }

  function needsExerciseItem(measure: StatisticMeasureReq) {
    return measure.field === 'quantity' && ['sum', 'avg'].includes(measure.function)
  }
  function missingExerciseItem(measure: StatisticMeasureReq) {
    if (!needsExerciseItem(measure)) return false
    const ids = new Set(measure.filters.filter(f => f.field === 'exerciseType' && f.operator === 'eq').map(f => f.value))
    const list = dictionary(measure.view, 'exerciseType')
    return ids.size !== 1 || !list?.options.some(o => o.parentId && ids.has(o.id))
  }

  const unavailable = computed(() => {
    if (!active.value) return false
    if (loading.value || !views.value.length) return true
    return measures.value.some(measure => {
      if (!measure?.view) return false
      const fields = views.value.find(v => v.code === measure.view)?.fields
      if (!fields?.find(f => f.code === measure.field)?.functions?.includes(measure.function)) return true
      return missingExerciseItem(measure) || measure.filters.some(filter => {
        const field = fields.find(f => f.code === filter.field)
        if (filterError(field, filter)) return true
        return (field?.dictionary || field?.kind === 'enum') && !options(measure.view, field).some(o => o.id === filter.value)
      })
    })
  })
  const source = { views, loading, error, unavailable, needsExerciseItem, missingExerciseItem, load, dictionary, loadDictionary, options, reset }
  provide(key, source)
  return source
}

export function useGoalStatistics() {
  return inject<ReturnType<typeof provideGoalStatistics>>(key)!
}

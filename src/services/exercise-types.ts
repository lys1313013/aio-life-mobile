import { request } from './api.ts'
import type { ExerciseTypeVO } from './api-payload.ts'
import { exerciseOptions } from './exercise-minutes.ts'

export type ExerciseType = ExerciseTypeVO & {
  id: string
  dictLabel: string
  path?: string
}

export function exercisePaths(types: ExerciseType[]): ExerciseType[] {
  const roots = new Map(types.filter(row => !row.parentId).map(row => [row.id, row.dictLabel]))
  return types.map(row => {
    const parent = row.parentId && roots.get(row.parentId)
    return { ...row, path: parent ? parent + ' / ' + row.dictLabel : row.dictLabel }
  })
}

export function enabledExerciseTypes(types: ExerciseType[]) {
  const roots = new Set(types.filter(type => !type.parentId && type.isEnabled !== 0).map(type => type.id))
  return types.filter(type => type.parentId && roots.has(type.parentId) && type.isEnabled !== 0)
}

/** 优先使用当前筛选内最近的可用项目，停用项目不参与默认选择。 */
export function defaultExerciseTypeId(types: ExerciseType[], filterId = '') {
  const enabled = enabledExerciseTypes(types)
  const filtered = filterId ? enabled.filter(type => type.id === filterId || type.parentId === filterId) : enabled
  const choices = filtered.length ? filtered : enabled
  let first = choices[0]
  for (const item of choices) {
    if (item.recentRank != null && (first.recentRank == null || item.recentRank < first.recentRank)) first = item
  }
  return first?.id || ''
}

export function exerciseChoices(types: ExerciseType[], history: boolean, search: string) {
  const choices = history ? types.filter(type => type.parentId) : enabledExerciseTypes(types)
  const parents = new Set(choices.map(type => type.parentId))
  const groups = types.filter(type => !type.parentId && parents.has(type.id))
  const terms = search.trim().toLowerCase().split(/\s+/)
  const matches = search.trim() ? choices.filter(item => {
    const aliases = exerciseOptions(item.extraData)?.aliases
    const text = [item.path || item.dictLabel, ...(Array.isArray(aliases) ? aliases : [])].join(' ').toLowerCase()
    return terms.every(term => text.includes(term))
  }) : choices
  const ranked = (key: 'recentRank' | 'frequentRank') =>
    choices.filter(item => item[key] != null && item.isEnabled !== 0).sort((a, b) => a[key]! - b[key]!)
  const recent = ranked('recentRank').slice(0, 4)
  const frequent = ranked('frequentRank').filter(item => !recent.includes(item)).slice(0, 4)
  return { groups, matches, shortcuts: [{ label: '最近', items: recent }, { label: '常用', items: frequent }].filter(row => row.items.length) }
}

export async function getExerciseTypes(): Promise<ExerciseType[]> {
  const rows = await request<ExerciseTypeVO[]>('/exerciseRecord/types')
  return exercisePaths(rows.map(row => {
    if (!row.id || typeof row.id !== 'string') throw new Error('运动类型缺少 ID')
    return { ...row, id: row.id, dictLabel: row.dictLabel || '未命名运动' }
  }))
}

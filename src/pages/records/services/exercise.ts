import { request } from '../../../services/api.ts'
import type { ExerciseType as ExerciseDictItem } from '../../../services/exercise-types.ts'
import type { ModalAnchor } from '../../../services/modal-motion.ts'
import { recordId } from '../../../services/records/contracts.ts'
export interface ExerciseStatisticsPoint {
  exerciseTypeId: string
  exerciseDate: string
  exerciseCount: number
  recordCount: number
}
export interface ExerciseRecord {
  id: string
  exerciseTypeId: string
  exerciseDate: string
  exerciseCount: number | null
  description?: string | null
}
export interface ExercisePage {
  items: ExerciseRecord[]
  total?: number | null
}
export interface ExerciseType {
  id: string
  dictLabel?: string
  label?: string
  icon?: string
  color?: string
}
export interface ExerciseCalendarDay {
  date: string
  label: string
  count: number
  anchor?: ModalAnchor
}
const exercisePageSize = 20
// 历史记录保留停用类型的关联，按用户实际配置读取完整字典。
export function fetchExerciseTypePage(page: number) {
  return request<{ items: ExerciseDictItem[]; total: number | null }>('/userDictData/query', 'GET', {
    dictType: 'exercise_type', page, pageSize: 200,
  })
}
export function fetchExercisePage(page = 1, exerciseTypeId = '', startDate = '', endDate = '') {
  return request<ExercisePage>('/exerciseRecord/query', 'GET', { page, pageSize: exercisePageSize, exerciseTypeId, startDate, endDate })
}
export async function fetchExerciseStatistics(exerciseTypeId = '', startDate = '', endDate = '') {
  const points = await request<ExerciseStatisticsPoint[]>('/exerciseRecord/statistics/summary', 'GET', { exerciseTypeId, startDate, endDate })
  if (!Array.isArray(points) || points.some(point => !Number.isSafeInteger(point?.recordCount) || point.recordCount < 0
    || !Number.isSafeInteger(point.exerciseCount))) {
    throw new Error('运动统计读取失败，请重试')
  }
  return points
}
export function saveExercise(payload) { return request<boolean>('/exerciseRecord' + (payload.id ? '/' + recordId(payload.id) : ''), payload.id ? 'PUT' : 'POST', payload) }
export function deleteExercises(ids: string[]) { return request('/exerciseRecord/deleteBatch', 'POST', { idList: ids.map(recordId) }) }
export function fetchCategoryTypes() { return request<any[]>('/userDictType/dictTypeEnum') }
export const categoryPageSize = 30
export function fetchCategoryPage(page = 1, dictType = 'exercise_type', isEnabled: number | null = null, parentId?: string) {
  return request<any>('/userDictData/query', 'GET', { page, pageSize: categoryPageSize, dictType, isEnabled, parentId })
}
/** 编辑个人分类时只覆盖实际改动，避免把基础值固化到个人配置。 */
export function categoryChanges(original, form) {
  const patch: Record<string, unknown> = { id: original.id }
  for (const key of ['dictLabel', 'dictValue', 'color', 'icon', 'sortOrder', 'isEnabled', 'remark', 'extraData']) {
    if (!(key in form)) continue
    let value = form[key]
    if (['dictValue', 'color', 'icon', 'remark'].includes(key)) {
      value = value || null
      if (!value && !original[key]) continue
    }
    if (value !== original[key]) patch[key] = value
  }
  return patch
}
export function saveCategory(payload) { return request<boolean>('/userDictData', payload.id ? 'PUT' : 'POST', payload) }
export function deleteCategory(id) { return request('/userDictData/' + recordId(id), 'DELETE') }

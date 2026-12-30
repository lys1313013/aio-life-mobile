import type { TimeRecord } from './dashboard.ts'
import { measuresMinutes } from './exercise-minutes.ts'
import { recordMinutes } from './time-format.ts'
import { endBounds } from './time-selection.ts'

interface ExerciseGroup {
  typeId: string
  indices: number[]
  total: number
}
export function groupExerciseSets(record: TimeRecord) {
  const groups = new Map<string, ExerciseGroup>()
  record.exercises?.forEach((item, index) => {
    let group = groups.get(item.exerciseTypeId)
    if (!group) {
      group = { typeId: item.exerciseTypeId, indices: [], total: 0 }
      groups.set(item.exerciseTypeId, group)
    }
    group.indices.push(index)
    const count = Number(item.exerciseCount)
    if (item.exerciseCount != null && Number.isFinite(count)) group.total += count
  })
  return Array.from(groups.values())
}

export function suggestedCount(record: TimeRecord, typeId: string, extraData: string | null | undefined, ranges: { min: number; max: number }[]) {
  if (measuresMinutes(extraData)) {
    const { startMinute, endMinute } = record
    const { min, max } = endBounds(ranges, startMinute)
    return endMinute >= min && endMinute <= max ? String(recordMinutes(record)) : ''
  }
  const matching = (record.exercises || []).filter((entry) => entry.exerciseTypeId === typeId)
  const previous = matching[matching.length - 1]
  return previous?.exerciseCount == null ? '' : String(previous.exerciseCount)
}

export function saveSet(record: TimeRecord, index: number, typeId: string, draft: string): string {
  if (!typeId || !/^\d+$/.test(draft.trim())) return '请选择运动类型并填写有效数量'
  const count = Number(draft.trim())
  if (!Number.isSafeInteger(count)) return '数量超出有效范围'
  const item = { exerciseTypeId: typeId, exerciseCount: count }
  if (index >= 0) {
    const previous = record.exercises?.[index]
    if (!previous || !record.exercises) return '运动组已变化，请重新选择'
    record.exercises[index] = { ...previous, ...item }
  } else {
    record.exercises = [...(record.exercises || []), item]
  }
  return ''
}

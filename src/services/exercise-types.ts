import { request } from './api.ts'

export interface ExerciseType {
  id: string
  dictLabel: string
  extraData?: string | null
  isEnabled?: number
  icon?: string
  color?: string
}

export function enabledExerciseTypes(types: ExerciseType[]) {
  return types.filter(type => type.isEnabled !== 0)
}

export async function getExerciseTypes(): Promise<ExerciseType[]> {
  const data = await request<{ dictDetailList?: ExerciseType[] }>(
    '/userDictType/getByDictType', 'GET', { dictType: 'exercise_type' },
  )
  return data.dictDetailList || []
}

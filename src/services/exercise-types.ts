import { request } from './api.ts'

export interface ExerciseType {
  id: string
  dictLabel: string
  icon?: string
  color?: string
}

export async function getExerciseTypes(): Promise<ExerciseType[]> {
  const data = await request<{ dictDetailList?: ExerciseType[] }>(
    '/userDictType/getByDictType', 'GET', { dictType: 'exercise_type' },
  )
  return data.dictDetailList || []
}

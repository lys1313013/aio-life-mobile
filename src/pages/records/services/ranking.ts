import { request } from '../../../services/api.ts'
import { recordId } from '../../../services/records/contracts.ts'

import type { Top250ItemVO } from '../../../services/api-payload'

type RequiredWorkFields = 'workId' | 'rank' | 'title' | 'subjectId'
export type RankingWork = Top250ItemVO & {
  [Field in RequiredWorkFields]: NonNullable<Top250ItemVO[Field]>
}

export function rankingRoute(kind: string, listId: string, workId: string, completed = false) {
  return '/pages/records/ranking?kind=' + (kind === 'read' ? 'read' : 'movie') +
    '&listId=' + encodeURIComponent(recordId(listId)) + '&workId=' + encodeURIComponent(recordId(workId)) +
    (completed ? '&completed=1' : '')
}

export async function fetchRankingWorks(kind: string, listId: string) {
  const items = await request<Top250ItemVO[]>((kind === 'read' ? '/read-record' : '/movie') +
    '/rankings/' + encodeURIComponent(recordId(listId)) + '/items')
  // #ifdef APP-ANDROID
  // Android 原生 JSON 转换会省略 null。阅读和观影都允许没有完成日期。
  if (Array.isArray(items)) {
    for (const work of items) {
      if (work && typeof work === 'object' && work.finishDate === undefined) work.finishDate = null
    }
  }
  // #endif
  if (!Array.isArray(items) || !items.every((w): w is RankingWork =>
    typeof w?.workId === 'string' && typeof w.title === 'string' && typeof w.subjectId === 'string' &&
    typeof w.rank === 'number' && Number.isInteger(w.rank) && w.rank >= 1 && w.rank <= 250 && typeof w.completed === 'boolean' &&
    (w.finishDate === null || (w.completed && typeof w.finishDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(w.finishDate)))
  )) throw new Error('榜单数据异常，请重试')
  return items
}

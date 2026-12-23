import type { ExpenseTagVO, ExpenseTagChangeVO, ExpenseTagSummaryVO, UserTagCreateReq, UserTagUpdateReq, UserTagVO } from '../../../services/api-payload.ts'
import { request } from '../../../services/domains/session-guard.ts'
import { queryPath } from '../../../services/query-path.ts'

export type Tag = ExpenseTagVO & { id: string; name: string; isEnabled: number }
export type UserTag = UserTagVO & Tag & { scope: string; bizTypes: string[] }
export const managerRoute = '/pages/finance/expense-tags'
const path = '/expense/tags'
export const listTags = () => request<UserTag[]>(path)
export const summary = (year?: string) => request<ExpenseTagSummaryVO[]>(queryPath(path + '/summary', { year }))
export const createTag = (draft: UserTagCreateReq) => request<UserTag>(path, 'POST', draft)
export const updateTag = (id: string, patch: UserTagUpdateReq) => request<UserTag>(path + '/' + id, 'PUT', patch)
export const removeTag = (id: string) => request(path + '/' + id, 'DELETE')
export const reorder = (tagIds: string[]) => request<UserTag[]>(path + '/order', 'PUT', { tagIds })
export const changeTags = (expenseIds: string[], tagIds: string[], action: string) =>
  request<ExpenseTagChangeVO[]>(path + '/batch', 'PUT', { expenseIds, tagIds, action })

export function brief(tag: Tag): Tag {
  return { id: tag.id, name: tag.name, color: tag.color, icon: tag.icon, isEnabled: tag.isEnabled }
}

export function tagPatch(before: UserTag, draft: UserTagCreateReq) {
  const patch: UserTagUpdateReq = {}
  if (before.name !== draft.name) patch.name = draft.name
  if (before.icon !== draft.icon) patch.icon = draft.icon
  if (before.color !== draft.color) patch.color = draft.color
  if (before.remark !== draft.remark) patch.remark = draft.remark
  if (before.isEnabled !== draft.isEnabled) patch.isEnabled = draft.isEnabled
  if (before.scope !== draft.scope) {
    patch.scope = draft.scope
    patch.bizTypes = draft.bizTypes
  }
  return patch
}

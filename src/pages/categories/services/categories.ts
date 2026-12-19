import type { ApiRequests, TimeTrackerCategoryOrderVO } from '../../../services/api-payload.ts'

import { request } from '../../../services/api.ts'
import { categoryPayload, readCategoryList, stringId } from '../../../services/admin/contract.ts'
export async function listCategories(admin = false) {
  if (admin) return readCategoryList(await request('/timeTrackerCategory/admin/list'))
  const [visible, hidden] = await Promise.all([request('/timeTrackerCategory/list'), request('/timeTrackerCategory/hidden')])
  return [...readCategoryList(visible), ...readCategoryList(hidden).map(row => ({ ...row, isEnabled: 0 }))]
}
export function saveCategory(form, original, admin = false) {
  const data = categoryPayload(form, original, admin)
  if (original) {
    for (const key of ['name', 'color', 'icon', 'description', 'isTrackTime', 'isEnabled', 'sortOrder']) {
      if (!(key in data)) continue
      if (key === 'icon' || key === 'description') {
        data[key] = data[key] || null
        if (data[key] === (original[key] || null)) delete data[key]
      } else if (data[key] === original[key]) delete data[key]
    }
    if ((data.parentId || null) === (original.parentId || null) && !!data.inheritParent === !!original.inheritParent) {
      delete data.parentId
      delete data.inheritParent
    }
  }
  const path = '/timeTrackerCategory' + (admin ? '/admin' : '') + (admin && original ? '/' + stringId(original.id) : '')
  return request(path, original ? 'PUT' : 'POST', data)
}
export function changeCategory(row, changes, admin = false) {
  if (admin) return request('/timeTrackerCategory/admin/' + stringId(row.id), 'PUT', changes)
  return request('/timeTrackerCategory', 'PUT', { id: row.templateId || stringId(row.id), templateId: row.templateId || (row.preset === true ? row.id : undefined), ...changes })
}
export function deleteCategory(row, admin = false) { return request('/timeTrackerCategory' + (admin ? '/admin' : '') + '/' + stringId(row.id), 'DELETE') }
export function sortCategories(rows) { return request('/timeTrackerCategory/reSort', 'POST', rows) }

export function movePublicCategory(move: ApiRequests['TimeTrackerCategoryAdminMoveReq']) {
  return request<TimeTrackerCategoryOrderVO[]>('/timeTrackerCategory/admin/order', 'PUT', move)
}

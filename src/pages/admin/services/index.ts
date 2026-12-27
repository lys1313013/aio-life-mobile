import { isAttachmentKey } from '../../../services/contract.ts'
import { missingRequired } from '../../../services/form-required.ts';
import { request } from '../../../services/api.ts'
import { specs, adminPayload } from './specs.ts'
import { flattenMenus, queryPath, readPage, stringId, protectedMenu, validateConfig } from '../../../services/admin/contract.ts'
export async function queryAdmin(kind, params) {
  const spec = specs[kind]
  if (!spec) throw Error('未知管理页面')
  const data = await request(queryPath(spec.query, spec.tree ? {} : params))
  if (spec.tree) return { items: flattenMenus(data).map(row => ({ ...row, title: row.meta?.title || row.name })), total: flattenMenus(data).length }
  if (spec.array) {
    if (!Array.isArray(data)) throw Error('配置数据异常')
    return { items: data, total: data.length }
  }
  return readPage(data, spec.id)
}
export async function saveAdmin(kind, form, original) {
  const spec = specs[kind], data = adminPayload(kind, form, original)
  if (original) stringId(original[spec.id])
  if (kind === 'users' && original && Object.keys(data).length === 1) return
  for (const key of ['dictTypeId','parentId']) if (data[key]) stringId(data[key])
  return request(spec.base + (original && !spec.updateRoot ? '/' + stringId(original[spec.id]) : ''), original ? 'PUT' : 'POST', data)
}
export function deleteAdmin(kind, row) {
  const spec = specs[kind]
  if (kind === 'menus' && protectedMenu(row)) throw Error('核心管理菜单不可删除')
  if (kind === 'user-dict' && !row.preset) throw Error('只能删除基础值')
  return request(spec.base + '/' + stringId(row[spec.id]), 'DELETE')
}
export function setMenuVisibleClients(row, bit) {
  if (protectedMenu(row)) throw Error('核心管理菜单必须展示')
  return request('/menu/admin/' + stringId(row.id) + '/visible-clients','PUT',{ visibleClients: row.visibleClients ^ bit })
}
export function setMenuSort(row, sortOrder) { return request('/menu/admin/' + stringId(row.id) + '/sort','PUT',{ sortOrder }) }
export function sortUserDict(row, target, delta) {
  if (row.dictType !== target.dictType || !row.preset || !target.preset) throw Error('只能在同一字典类型下调整基础值顺序')
  return request('/userDictData/admin/reSort','POST',{ dictType: row.dictType, dragId: stringId(row.id), targetId: stringId(target.id), position: delta < 0 ? 'before' : 'after' })
}
export function saveConfig(row, value) { return request('/system-config/' + encodeURIComponent(row.configKey),'PUT',{ configValue: validateConfig(row, value) }) }
export function feedbackDetail(row) { return request('/feedback/admin/' + stringId(row.id)) }
export function replyFeedback(row, content, fileIds) {
  if (missingRequired('reply', { content })) throw Error('请输入回复内容')
  if (!fileIds.every(isAttachmentKey)) throw Error('附件 ID 异常，请重新上传')
  return request('/feedback/admin/' + stringId(row.id) + '/reply','POST',{ content: content.trim(), fileIds })
}
export function feedbackStatus(row, status) { return request('/feedback/admin/' + stringId(row.id) + '/status','PUT',{ status }) }
export function batchCloseFeedback(ids) { if (!ids.length) throw Error('请选择反馈'); return request('/feedback/admin/batch','POST',{ idList: ids.map(stringId), action:'CLOSE' }) }
export async function adminOptions(kind) {
  if (kind === 'dict-data') {
    const rows = []; let page = 1; let total = 1
    while (rows.length < total) { const result = readPage(await request(queryPath('/sysDictType/query',{page: page++,pageSize:100})), 'id'); if (!result.items.length) break; rows.push(...result.items); total = result.total }
    return rows.map(row => ({ label:row.dictName, value:row.id, type:row.dictType }))
  }
  if (kind === 'user-dict') return request('/userDictType/dictTypeEnum')
  if (kind === 'menus') return request('/menu/admin/role-options')
  if (kind === 'config') return request('/feedback/admin/admin-users')
  return []
}

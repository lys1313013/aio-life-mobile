import type { WardrobeCategorySaveReq, WardrobePresetVO } from '../../../services/api-payload.ts'
import { request } from '../../../services/api.ts'
import { recordId } from '../../../services/records/contracts.ts'

const path = '/system/wardrobe-categories'

export type Preset = WardrobePresetVO & { id: string; name: string; sortOrder: number }
export type Draft = { id: string; name: string; parentId: string; icon: string; sortOrder: string }

function readPreset(row: WardrobePresetVO): Preset {
  if (!row || typeof row.name !== 'string' || !Number.isInteger(row.sortOrder)) throw Error('公共分类数据异常')
  return { ...row, id: recordId(row.id), parentId: row.parentId === null ? null : recordId(row.parentId) }
}

export async function listPresets() {
  const rows = await request<WardrobePresetVO[]>(path)
  if (!Array.isArray(rows)) throw Error('公共分类数据异常')
  return rows.map(readPreset)
}

export function presetGroups(rows: Preset[]) {
  const sorted = [...rows].sort((a,b) => a.sortOrder - b.sortOrder || a.id.length - b.id.length || a.id.localeCompare(b.id))
  const children = new Map<string, Preset[]>()
  for (const row of sorted) {
    if (!row.parentId) continue
    const group = children.get(row.parentId) || []
    group.push(row)
    children.set(row.parentId, group)
  }
  return sorted.filter(row => !row.parentId).map(parent => ({
    parent, rows: [parent, ...(children.get(parent.id) || [])],
  }))
}

export async function savePreset(form: Draft) {
  const name = form.name.trim()
  if (!name || name.length > 50) throw Error('请输入不超过50字的分类名称')
  const sortOrder = Number(form.sortOrder)
  if (!form.sortOrder.trim() || !Number.isInteger(sortOrder) || sortOrder < -2147483648 || sortOrder > 2147483647)
    throw Error('请输入有效的整数排序值')
  const data: WardrobeCategorySaveReq = { name, icon: form.icon || null, parentId: form.parentId ? recordId(form.parentId) : null, sortOrder }
  return readPreset(await request<WardrobePresetVO>(form.id ? path + '/' + recordId(form.id) : path, form.id ? 'PUT' : 'POST', data))
}

export function deletePreset(id: string) {
  return request(path + '/' + recordId(id), 'DELETE')
}

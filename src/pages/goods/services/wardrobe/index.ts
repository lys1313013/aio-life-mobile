import {request} from '../../../../services/api.ts'
import { changedFields } from '../../../../services/api-payload.ts'
import {categoryPayload,flattenCategories,id,itemPayload,readItems} from './contract.ts'
export async function loadWardrobe(){const [items,categories,stats]=await Promise.all([request('/wardrobe/items'),fetchWardrobeCategories(),request('/wardrobe/stats')]);return {items:readItems(items),categories,stats}}
export async function itemDetail(value){const row=await request('/wardrobe/items/'+id(value));id(row.id);return row}
export async function saveItem(form, original) {
  const values = itemPayload(form)
  if (!original) return request('/wardrobe/items', 'POST', values)
  const patch = changedFields(original.values, values)
  if (Object.keys(patch).length === 0) return
  return request('/wardrobe/items/' + id(original.id), 'PUT', patch)
}
export function deleteItem(row){return request('/wardrobe/items/'+id(row.id),'DELETE')}
export async function saveCategory(form, original) {
  const payload = categoryPayload(form, original)
  await request('/wardrobe/categories' + (original ? '/' + id(original.id) : ''), original ? 'PUT' : 'POST', payload)
  return payload
}
export function deleteCategory(row){if(row.preset===true)throw Error('系统预设分类不可删除');return request('/wardrobe/categories/'+id(row.id),'DELETE')}

export function fetchWardrobeCategories() { return request('/wardrobe/categories').then(flattenCategories) }

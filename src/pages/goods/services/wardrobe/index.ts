import {request} from '../../../../services/api.ts'
import {categoryPayload,flattenCategories,id,itemPayload,readItems} from './contract.ts'
export async function loadWardrobe(){const [items,categories,stats]=await Promise.all([request('/wardrobe/items'),fetchWardrobeCategories(),request('/wardrobe/stats')]);return {items:readItems(items),categories,stats}}
export async function itemDetail(value){const row=await request('/wardrobe/items/'+id(value));id(row.id);return row}
export function saveItem(form,original){return request('/wardrobe/items'+(original?'/'+id(original.id):''),original?'PUT':'POST',itemPayload(form))}
export function deleteItem(row){return request('/wardrobe/items/'+id(row.id),'DELETE')}
export async function saveCategory(form, original) {
  const payload = categoryPayload(form, original)
  await request('/wardrobe/categories' + (original ? '/' + id(original.id) : ''), original ? 'PUT' : 'POST', payload)
  return payload
}
export function deleteCategory(row){if(row.preset===true)throw Error('系统预设分类不可删除');return request('/wardrobe/categories/'+id(row.id),'DELETE')}

export function fetchWardrobeCategories() { return request('/wardrobe/categories').then(flattenCategories) }

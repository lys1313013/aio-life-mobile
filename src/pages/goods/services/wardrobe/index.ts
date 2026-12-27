import { request } from '../../../../services/api.ts'
import { changedFields, type WardrobeItemPageVO } from '../../../../services/api-payload.ts'
import { queryPath } from '../../../../services/query-path.ts'
import { categoryPayload, flattenCategories, id, itemPayload, readWardrobePage, type wardrobeQuery } from './contract.ts'
export function fetchWardrobeItems(page: number, query: ReturnType<typeof wardrobeQuery>) {
  const path = queryPath('/wardrobe/items', { page, pageSize: 30, ...query })
  return request<WardrobeItemPageVO>(path).then(data => readWardrobePage(data, page))
}
export async function itemDetail(value){const row=await request('/wardrobe/items/'+id(value));id(row.id);return row}
export async function saveItem(form, original) {
  const values = itemPayload(form)
  if (!original) return request('/wardrobe/items', 'POST', values)
  const patch = changedFields(original.values, values)
  if (Object.keys(patch).length === 0) return
  return request('/wardrobe/items/' + id(original.id), 'PUT', patch)
}
export function deleteItem(row){return request('/wardrobe/items/'+id(row.id),'DELETE')}
export async function saveCategory(form, original, siblings) {
  const payload = categoryPayload(form, original, siblings)
  await request('/wardrobe/categories' + (original ? '/' + id(original.id) : ''), original ? 'PUT' : 'POST', payload)
  return payload
}
export function deleteCategory(row){if(row.preset===true)throw Error('系统预设分类不可删除');return request('/wardrobe/categories/'+id(row.id),'DELETE')}

export function fetchWardrobeCategories() { return request('/wardrobe/categories').then(flattenCategories) }

// 每个衣橱页持有一份，首屏还在加载时打开新增也复用同一个请求。
export function createWardrobeCategoryLoader() {
  let cached: ReturnType<typeof fetchWardrobeCategories> | null = null
  return () => {
    if (!cached) {
      cached = fetchWardrobeCategories().catch(error => {
        cached = null
        throw error
      })
    }
    return cached
  }
}

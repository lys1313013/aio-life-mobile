import { itemSortParam, type ItemSort } from '../item-sort.ts';
import { isAttachmentKey } from '../../../../services/contract.ts';
import { nextCategoryOrder } from '../../../../services/category-order.ts';
import { missingRequired } from '../../../../services/form-required.ts';
import type { WardrobeItemPageVO } from '../../../../services/api-payload.ts';
import { readPageTotal } from '../../../../services/pagination.ts';
export function id(value) {if(typeof value!=='string'||!/^\d+$/.test(value))throw Error('ID数据异常');return value}
export const wardrobeStatuses = [
  { value: '1', label: '使用中' },
  { value: '4', label: '吃灰中' },
  { value: '2', label: '已破损' },
  { value: '3', label: '已赠出' },
]
export function wardrobeStatusLabel(status) {
  return wardrobeStatuses.find(option => option.value === status)?.label
}
export const seasons=['春','夏','秋','冬']
export function flattenCategories(rows,depth=0){if(!Array.isArray(rows))throw Error('分类数据异常');return rows.flatMap(row=>{id(row.id);return [{...row,depth},...flattenCategories(row.children||[],depth+1)]})}
export function itemPayload(form) {
  if (missingRequired('wardrobe', form)) throw Error('请输入衣物名称')
  const purchasePrice = form.purchasePrice == null || form.purchasePrice === '' ? null : Number(form.purchasePrice)
  if (purchasePrice !== null && (!Number.isFinite(purchasePrice) || purchasePrice < 0)) throw Error('价格必须为非负数')
  if (!Array.isArray(form.season) || form.season.some(value => !seasons.includes(value))) throw Error('季节数据异常')
  if (form.fileId && !isAttachmentKey(form.fileId)) throw Error('附件 ID 无效')
  return {
    name: form.name.trim(),
    isPinned: form.isPinned,
    rating: form.rating,
    status: form.status,
    categoryId: form.categoryId ? id(form.categoryId) : null,
    color: form.color || null,
    brand: form.brand || null,
    season: [...form.season],
    purchaseDate: form.purchaseDate || null,
    purchasePrice,
    fileId: form.fileId || null,
    size: form.size || null,
    remark: form.remark || null,
  }
}
export function categoryPayload(form, original, siblings) {
  if (original?.preset === true) throw Error('系统预设分类不可修改')
  if (missingRequired('wardrobe', form)) throw Error('请输入分类名称')
  if (original && form.parentId === original.id) throw Error('不能选择自身为父分类')
  const parentId = form.parentId ? id(form.parentId) : null
  const payload = { name: form.name.trim(), icon: form.icon, parentId }
  if (original && original.parentId === parentId) return payload
  return { ...payload, sortOrder: nextCategoryOrder(siblings) }
}
export function readItems(rows){if(!Array.isArray(rows))throw Error('衣物数据异常');rows.forEach(row=>{id(row.id);if(row.categoryId)id(row.categoryId);if(row.season!=null&&(!Array.isArray(row.season)||row.season.some(value=>!seasons.includes(value))))throw Error('季节数据异常')});return rows}
export function wardrobeQuery(keyword: string, categoryId: string, season: string[], sort: ItemSort | null) {
  return {
    keyword: keyword.trim() || undefined,
    categoryId: categoryId || undefined,
    season,
    sort: itemSortParam(sort),
  }
}

export function readWardrobePage(data: WardrobeItemPageVO, page = 1) {
  const total = readPageTotal(data?.total)
  const totalValue = data?.totalValue
  const seasonCount = seasons.map(value => {
    const count = readPageTotal(data?.seasonCount?.[value])
    if (count == null) throw Error('衣橱季节统计异常')
    return count
  })
  if (total == null || typeof totalValue !== 'number' || !Number.isFinite(totalValue)) {
    throw Error('衣橱统计数据异常')
  }
  if (page === 1 ? !Array.isArray(data.usedCategoryIds) : data.usedCategoryIds !== null) {
    throw Error('衣橱类型数据异常')
  }
  const usedCategoryIds = data.usedCategoryIds?.map(id) ?? null
  return { items: readItems(data.items), total, totalValue, seasonCount, usedCategoryIds }
}

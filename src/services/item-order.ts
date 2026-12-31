import type { HouseholdItemVO, ItemMoveReq, MembershipVO } from './api-payload.ts'
import { membershipDate } from './membership-status.ts'
import { request } from './api.ts'

export type OrderResource = '/device' | '/wardrobe/items' | '/wardrobe/outfits' | '/membership' | '/household/items'

type Item = {
  id: string | null
  name: string | null
  isPinned?: number | null
  fileId?: string | null
  type?: string | null
  typeId?: string | null
  categoryId?: string | null
  categoryName?: string | null
  category?: string | null
  providerIconKey?: string | null
  brand?: string | null
  spec?: string | null
  location?: string | null
  size?: string | null
  color?: string | null
  purchaseDate?: string | null
  status?: MembershipVO['status'] | HouseholdItemVO['status']
  expiryDate?: string | null
}

export type OrderVisual = { icon?: string; color?: string; backgroundColor?: string; preview?: string }

export type OrderRow = {
  id: string
  name: string
  isPinned?: number
  detail: string
  fileId?: string
  visual?: OrderVisual
  provider?: { category?: string; iconKey?: string }
}

// 面板只接收辨认记录所需的字段，附件沿用列表的鉴权加载和缓存。
export function orderRows(items: Item[], resource: OrderResource, visualFor?: (id: string) => OrderVisual): OrderRow[] {
  const visuals = new Map<string, OrderVisual>()
  return items.map(row => {
    const item: OrderRow = {
      id: row.id ?? '', name: row.name ?? '', isPinned: row.isPinned ?? 0,
      fileId: row.fileId ?? undefined, detail: '',
    }
    if (resource === '/membership') {
      item.provider = { iconKey: row.providerIconKey ?? undefined, category: row.category ?? undefined }
      item.detail = membershipDate({
        expiryDate: row.expiryDate ?? null,
        status: typeof row.status === 'string' ? row.status : null,
      }, 'order')
      return item
    }
    if (!item.fileId && visualFor) {
      const key = row.type ?? row.typeId ?? row.categoryId ?? ''
      if (!visuals.has(key)) visuals.set(key, visualFor(key))
      item.visual = visuals.get(key)
    }
    const parts = resource === '/device' ? [row.spec, row.purchaseDate]
      : resource === '/wardrobe/items' ? [row.brand, row.color, row.size]
      : [row.brand, row.spec, row.location]
    item.detail = parts.filter(Boolean).join(' · ') || row.categoryName || ''
    return item
  })
}

export type OrderResult = { ids: string[]; move: ItemMoveReq }

/** 按服务端全量顺序投影每个已加载的分类，只更新被移动记录的固定状态。 */
export function orderedItems<T extends { id: string | null }>(rows: T[], { ids, move }: OrderResult): T[] {
  const positions = new Map(ids.map((id, index) => [id, index] as const))
  const position = (row: T) => positions.get(row.id ?? '') ?? ids.length
  return rows.map(row => row.id === move.id && move.isPinned != null
    ? { ...row, isPinned: move.isPinned } : row).sort((a, b) => position(a) - position(b))
}

/** destination 是移除来源后要插入的位置。组交界处允许位置不变、只改变固定状态。 */
export function planMove(rows: OrderRow[], source: number, destination: number, pinned: number | undefined) {
  const item = rows[source]
  if (!item?.id || destination < 0 || destination >= rows.length) return null
  if (source === destination && (pinned == null || pinned === item.isPinned)) return null
  const preview = [...rows]
  preview.splice(source, 1)
  const next = preview[destination], previous = preview[destination - 1]
  const inGroup = (row: OrderRow) => !!row && (pinned == null || row.isPinned === pinned)
  const after = inGroup(previous) ? (destination > source || !inGroup(next)) : !inGroup(next) && pinned === 1
  const target = after ? previous : next
  const move: ItemMoveReq = { id: item.id, after }
  if (pinned != null) move.isPinned = pinned
  if (inGroup(target)) move.targetId = target.id
  else if (pinned == null) return null
  preview.splice(destination, 0, pinned == null ? item : { ...item, isPinned: pinned })
  return { move, preview }
}

export async function moveItem(resource: OrderResource, move: ItemMoveReq): Promise<OrderResult> {
  const ids = await request<string[]>(resource + '/order', 'PUT', move)
  if (!Array.isArray(ids) || !ids.includes(move.id) || (move.targetId != null && !ids.includes(move.targetId))
      || ids.some(id => typeof id !== 'string') || new Set(ids).size !== ids.length) {
    throw Error('排序结果异常，请刷新列表')
  }
  return { ids, move }
}

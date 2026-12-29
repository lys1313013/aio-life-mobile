import type { ItemMoveReq } from './api-payload.ts'
import { request } from './api.ts'

export type OrderResource = '/device' | '/wardrobe/items' | '/membership' | '/household/items'

type Item = {
  id: string | null
  name: string | null
  isPinned?: number | null
  brand?: string | null
  spec?: string | null
  location?: string | null
  size?: string | null
  color?: string | null
  purchaseDate?: string | null
  expiryDate?: string | null
}

export type OrderRow = {
  id: string
  name: string
  isPinned?: number
  detail: string
}

// 排序面板只需要辨认记录的文字和固定状态，避免向微信视图层重复发送完整列表。
export function orderRows(items: Item[], resource: OrderResource): OrderRow[] {
  return items.map(row => {
    let parts: (string | null | undefined)[]
    switch (resource) {
      case '/device': parts = [row.spec, row.purchaseDate]; break
      case '/wardrobe/items': parts = [row.brand, row.color, row.size]; break
      case '/membership': parts = [row.expiryDate ? row.expiryDate + ' 到期' : '终生有效']; break
      case '/household/items': parts = [row.brand, row.spec, row.location]; break
    }
    return { id: row.id ?? '', name: row.name ?? '', isPinned: row.isPinned ?? 0, detail: parts.filter(Boolean).join(' · ') }
  })
}

export function orderedItems<T extends { id: string | null }>(rows: T[], ids: string[]): T[] {
  const positions = new Map(ids.map((id, index) => [id, index] as const))
  const position = (row: T) => positions.get(row.id ?? '') ?? ids.length
  return [...rows].sort((a, b) => position(a) - position(b))
}

export function canMove(rows: OrderRow[], from: number, to: number) {
  const source = rows[from], target = rows[to]
  return !!source?.id && !!target?.id && from !== to && (source.isPinned === 1) === (target.isPinned === 1)
}

export async function moveItem(resource: OrderResource, move: ItemMoveReq) {
  const ids = await request<string[]>(resource + '/order', 'PUT', move)
  if (!Array.isArray(ids) || !ids.includes(move.id) || !ids.includes(move.targetId)
      || ids.some(id => typeof id !== 'string') || new Set(ids).size !== ids.length) {
    throw Error('排序结果异常，请刷新列表')
  }
  return ids
}

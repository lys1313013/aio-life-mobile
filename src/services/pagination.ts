// PageResp.total 为 JSON 整数，未提供时保持未知。
export function readPageTotal(value: unknown): number | null {
  if (value == null) return null
  const total = value
  if (typeof total !== 'number' || !Number.isSafeInteger(total) || total < 0) throw new Error('列表读取失败，请重试')
  return total
}

export function hasMorePageItems(count: number, total: number | null, ended = false): boolean {
  return !ended && (total == null || count < total)
}

// 保持首次出现顺序，后页重复项更新已有字段，不丢掉前页独有的附属字段。
export function mergePageItems<T extends { id: string }>(previous: T[], incoming: T[]): T[] {
  const result: T[] = []
  const positions = new Map<string, number>()
  for (const item of [...previous, ...incoming]) {
    if (typeof item?.id !== 'string' || !item.id) throw new Error('列表读取失败，请重试')
    const index = positions.get(item.id)
    if (index == null) {
      positions.set(item.id, result.length)
      result.push(item)
    } else result[index] = { ...result[index], ...item }
  }
  return result
}

// 依据实际合并后的条数判定末页，不能用页码乘 pageSize 估算已加载数量。
export function mergePageResult<T extends { id: string }>(
  previous: T[], result: { items: T[]; total?: number | null },
) {
  const total = readPageTotal(result.total)
  const items = mergePageItems(previous, result.items)
  return { items, total, hasMore: hasMorePageItems(items.length, total, result.items.length === 0) }
}

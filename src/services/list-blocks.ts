// 分组大小须为所有支持列数的公倍数，避免分组边界出现半行。
export function listBlocks<T>(rows: T[], size: number, limit: number) {
  const blocks: T[][] = []
  const end = Math.min(rows.length, limit)
  for (let start = 0; start < end; start += size) {
    blocks.push(rows.slice(start, Math.min(start + size, end)))
  }
  return blocks
}

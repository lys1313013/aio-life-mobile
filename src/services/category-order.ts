// 同级第一项从 0 开始，沿用分类间隔 10。序号由接口按 Java Integer 接收。
export function nextCategoryOrder(siblings: ReadonlyArray<{ sortOrder?: number | null }>) {
  const last = siblings.reduce((max, item) => Math.max(max, item.sortOrder ?? 0), -10)
  return Math.min(last + 10, 2_147_483_647)
}

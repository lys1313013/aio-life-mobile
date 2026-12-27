// 只记录成功写入的版本；页面数据仍由当前页面持有，不持久化到本地存储。
export const PAGE_REFRESH_INTERVAL_MS = 60 * 60 * 1000
const revisions: Record<string, number> = {}
// 仅抵消当前页面已通过编辑回调同步的写入。其他页面、并发写入和过期机制仍独立生效。
export function pageDataSignature(keys: string[], applied?: Record<string, number>) {
  return keys.map(key => key + ':' + ((revisions[key] || 0) - (applied?.[key] || 0))).join('|')
}
export function invalidatePageAfterWrite(path: string, method: string) {
  if (method === 'GET' || /^\/goals\/(?:\d+\/)?period\/preview$/.test(path)) return
  if (method === 'DELETE' && path.startsWith('/wardrobe/draft-photos/')) return
  if (/^\/wardrobe\/outfits(?:\/|$)/.test(path)) {
    revisions.wardrobeOutfits = (revisions.wardrobeOutfits || 0) + 1
    return
  }
  const root = path.split('?')[0].split('/')[1]
  if (root) revisions[root] = (revisions[root] || 0) + 1
  if (/^\/expense\/[^/]+\/device$/.test(path.split('?')[0])) revisions.device = (revisions.device || 0) + 1
  if (/^\/system\/wardrobe-categories(?:\/|$)/.test(path)) revisions.wardrobe = (revisions.wardrobe || 0) + 1
  if (root === 'device') revisions.expense = (revisions.expense || 0) + 1
}
export function createPageFreshness() {
  let snapshot: { owner: string; signature: string; at: number } | null = null
  return {
    needed(owner: string, signature: string, now = Date.now()) {
      return !snapshot || snapshot.owner !== owner || snapshot.signature !== signature
        || now - snapshot.at >= PAGE_REFRESH_INTERVAL_MS
    },
    loaded(owner: string, signature: string, now = Date.now()) { snapshot = { owner, signature, at: now } },
    clear() { snapshot = null },
  }
}

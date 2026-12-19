import { watch } from 'vue'
import { session } from './session.ts'
import { restoreMenuUnlocks } from './secondary-lock.ts'
import { clearLifeCatalogCache } from './life-catalog-cache.ts'

// 仅保存在当前登录的内存中，配置最多复用 12 小时；不延长密码解锁有效期。
const CACHE_TTL_MS = 12 * 60 * 60 * 1000
type MenuAccess = { ids: string[]; menus: any[] }
let snapshot: MenuAccess | null = null
let expiresAt = 0
let generation = 0
let pending: Promise<MenuAccess> | null = null

export function invalidateMenuAccessCache() {
  generation++
  snapshot = null
  expiresAt = 0
  pending = null
}

watch(() => session.token, invalidateMenuAccessCache, { flush: 'sync' })

export function cachedMenuAccess(): MenuAccess | null {
  return session.token && Date.now() < expiresAt ? snapshot : null
}

export function invalidateMenuAccessAfterWrite(path: string, method: string) {
  if (method === 'GET') return
  path = path.split('?')[0]
  if (path === '/menu/preferences' || path === '/menu/admin' || path.startsWith('/menu/admin/')) clearLifeCatalogCache()
  if (['/auth/secondary-lock/menus', '/auth/secondary-password', '/auth/reset-secondary-password'].includes(path)
    || path === '/menu/admin' || path.startsWith('/menu/admin/')) invalidateMenuAccessCache()
}

export function loadMenuAccess(fetch: (path: string) => Promise<any>): Promise<MenuAccess> {
  const cached = cachedMenuAccess()
  if (cached) return Promise.resolve(cached)
  if (pending) return pending
  const token = session.token
  const version = generation
  const current = () => !!token && token === session.token && version === generation
  const operation = (async () => {
    if (!current()) throw new Error('登录状态已变化，请重试')
    const ids = await fetch('/auth/secondary-lock/menus')
    if (!current()) throw new Error('菜单锁配置已变化，请重试')
    if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) throw new Error('菜单锁数据异常，请重试')
    const startedAt = Date.now()
    const [menus, unlocks] = ids.length ? await Promise.all([
      fetch('/menu/all?client=mobile'),
      // 查询失败时保留手动解锁入口，不能把失败当作已授权。
      fetch('/auth/secondary-lock/unlocks').catch(() => null),
    ]) : [[], null]
    if (!current()) throw new Error('菜单锁配置已变化，请重试')
    const locked = new Set(ids)
    const remaining = new Map<string, number>()
    const valid = unlocks && typeof unlocks === 'object' && !Array.isArray(unlocks)
    function validateTree(nodes: any[], inherited?: number) {
      if (!Array.isArray(nodes)) throw new Error('菜单锁数据异常，请重试')
      for (const node of nodes) {
        if (!node || typeof node !== 'object') throw new Error('菜单锁数据异常，请重试')
        // 后端按原始锁路径计时，移动端按叶菜单展示。任一上级锁未解锁都不能展示。
        let ttl = inherited
        if (locked.has(node.meta?.menuId)) {
          const value = valid && unlocks[node.path]
          const own = Number.isInteger(value) && value > 0 && value <= 30 * 60 * 1000 ? value : 0
          ttl = Math.min(ttl ?? own, own)
        }
        if (ttl !== undefined && ttl > 0 && typeof node.path === 'string' && node.path.startsWith('/'))
          remaining.set(node.path, ttl)
        if (node.children != null) validateTree(node.children, ttl)
      }
    }
    validateTree(menus)
    restoreMenuUnlocks(remaining, startedAt)
    snapshot = { ids, menus }
    expiresAt = Date.now() + CACHE_TTL_MS
    return snapshot
  })()
  pending = operation
  // 失效后可能已有新请求；旧请求完成时不能清除新请求。
  const clearPending = () => { if (pending === operation) pending = null }
  operation.then(clearPending, clearPending)
  return operation
}

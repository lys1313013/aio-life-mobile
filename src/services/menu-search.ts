import { shallowRef, watch } from 'vue'
import { request } from './api.ts'
import type { MenuSearchKeywordsVO } from './api-payload.ts'
import { session } from './session.ts'

// 只在当前登录内存中覆盖目录别名，不延长目录或菜单授权的缓存时间。
export const searchKeywords = shallowRef<Map<string, string[]> | null>(null)
let version = ''
let generation = 0
watch(() => session.token, () => {
  generation++
  version = ''
  searchKeywords.value = null
}, { flush: 'sync' })

export async function refreshSearchKeywords() {
  if (!session.token) return
  const current = ++generation
  try {
    const data = await request<MenuSearchKeywordsVO>('/menu/search-keywords', 'GET',
      { client: 'mobile', ...(version ? { version } : {}) })
    if (current !== generation || !data?.version || !Array.isArray(data.items)) return
    const next = new Map<string, string[]>()
    for (const row of data.items) {
      if (typeof row.menuId !== 'string' || !Array.isArray(row.searchKeywords)) return
      next.set(row.menuId, row.searchKeywords)
    }
    searchKeywords.value = next
    version = data.version
  } catch {
    // 后台校验失败时仍可搜索已有目录，下次展开重新校验。
  }
}

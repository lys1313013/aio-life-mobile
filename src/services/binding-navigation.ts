import { ref } from 'vue'
import { invalidateHomeBindingNavigation } from './home-refresh.ts'
import { clearLifeCatalogCache } from './life-catalog-cache.ts'
import { invalidateMenuAccessCache } from './menu-access-cache.ts'
import { menuVisuals, menuVisualState } from './menu-visuals.ts'
import { session } from './session.ts'

export const ACCOUNT_BINDINGS_PAGE = '/pages/profile-settings/bindings'
export const bindingNavigationRevision = ref(0)

export function isAccountBindingWrite(url: string, method: string) {
  const path = url.split('?')[0]
  return method !== 'GET' &&
    (path === '/userbinds' || /^\/userbinds\/\d+$/.test(path) ||
      path === '/weread/connection' || path === '/weread/disconnect')
}

let refreshVersion = 0
export async function refreshBindingNavigation(fetch: (path: string) => Promise<any>, bindingWritten = false) {
  const token = session.token
  if (!token) return
  const version = ++refreshVersion
  const previous = JSON.stringify(menuVisualState.bindingRequiredPaths)
  if (bindingWritten) {
    invalidateMenuAccessCache()
    clearLifeCatalogCache()
    // 业务页面等待成功写入后的绑定状态，避免回退时展示旧业务。
    menuVisualState.ready = false
  }
  await menuVisuals.load(fetch, true)
  if (version !== refreshVersion || token !== session.token) return
  if (bindingWritten || previous !== JSON.stringify(menuVisualState.bindingRequiredPaths)) {
    invalidateMenuAccessCache()
    clearLifeCatalogCache()
    invalidateHomeBindingNavigation()
    bindingNavigationRevision.value++
  }
}

import { observePageStack, pushPage } from './page-push.ts'
import { computed, onMounted, ref, watch } from 'vue'
import { request } from './api.ts'
import { isBusinessDestination, lockedMenuPaths, matchesNativeMenu, nativeMenuTitle } from './life-catalog.ts'
import { requestUnlock, secondaryLock, unlockNavigationRevision, isMenuUnlocked, setMenuChecking } from './secondary-lock.ts'
import { session } from './session.ts'
import { cachedMenuAccess, loadMenuAccess } from './menu-access-cache.ts'
import { menuVisuals, menuVisualState } from './menu-visuals.ts'
import { ACCOUNT_BINDINGS_PAGE } from './binding-route.ts'

function requiresBinding(url: string) {
  return menuVisualState.bindingRequiredPaths.some(path => matchesNativeMenu(url, path))
}

function currentPageUrl() {
  // #ifdef WEB
  const hash = window.location.hash.slice(1)
  if (hash.startsWith('/pages/')) return hash
  // #endif
  const pages = getCurrentPages()
  const page = pages[pages.length - 1]
  if (!page?.route) return ''
  const route = '/' + page.route
  const options = (page as any).options
  if (typeof options?.kind === 'string') return route + '?kind=' + encodeURIComponent(options.kind)
  if (options?.admin === '1') return route + '?admin=1'
  return route
}

// 每个页面固定自己的路由，避免后台刷新菜单时读到栈顶其他页面的标题。
export function useMenuPageTitle() {
  const url = ref('')
  onMounted(() => { observePageStack(); url.value = currentPageUrl() })
  return computed(() => url.value ? nativeMenuTitle(url.value, menuVisualState.menus) : '')
}

/** 直达、回退与解锁过期时，已挂载的页面也按本地菜单锁限制展示。 */
export function useMenuPageDisplay() {
  onMounted(observePageStack)
  const path = ref('')
  // #ifdef WEB
  // 只同步当前页面的浏览器标题，保留隐藏页面和详情页各自的导航状态。
  watch(() => path.value ? nativeMenuTitle(path.value, menuVisualState.menus) : '', title => {
    if (title && path.value === currentPageUrl()) uni.setNavigationBarTitle({ title })
  })
  // #endif
  const initialized = ref(false)
  const config = ref<Awaited<ReturnType<typeof loadMenuAccess>> | null>(null)
  // 首次挂载前尚未检查，不能把未初始化当作读取失败。
  const loading = ref(true)
  const ready = computed(() => initialized.value && (!needsMenuCheck(path.value)
    || (!!config.value && menuVisualState.ready)))
  const bindingRequired = computed(() => ready.value && requiresBinding(path.value))
  const locked = computed(() => config.value
    ? lockedMenuPaths(path.value, config.value.menus, config.value.ids).some(menu => !isMenuUnlocked(menu))
    : false)
  let refreshVersion = 0
  async function refresh() {
    const version = ++refreshVersion
    if (!initialized.value) {
      path.value = currentPageUrl()
      initialized.value = true
    }
    if (!needsMenuCheck(path.value)) {
      loading.value = false
      return
    }
    const cached = cachedMenuAccess()
    if (cached && menuVisualState.ready) {
      config.value = cached
      loading.value = false
      // 已有绑定状态可直接使用；到期的菜单外观配置继续在后台刷新。
      void menuVisuals.load(request)
      return
    }
    const token = session.token
    loading.value = true
    try {
      const [current] = await Promise.all([loadMenuAccess(request), menuVisuals.load(request)])
      if (version === refreshVersion && session.token === token) config.value = current
    } catch (_) {
      // 配置读取失败时保留页面占位，可手动重试。
    } finally {
      if (version === refreshVersion && session.token === token) loading.value = false
    }
  }
  watch(() => session.token, () => {
    config.value = null
    if (initialized.value) void refresh()
  })
  // 直达时业务请求可能先返回 2001，导致正在读取的配置失效。验证后重新确认父子菜单的授权。
  watch(() => secondaryLock.verified, () => {
    if (initialized.value && needsMenuCheck(path.value) && !cachedMenuAccess() && (!ready.value || locked.value))
      void refresh()
  })
  async function unlock() {
    if (!ready.value) await refresh()
    if (bindingRequired.value) {
      pushPage({ url: ACCOUNT_BINDINGS_PAGE })
    } else if (locked.value) await checkMenuAccess(path.value)
  }
  return { ready, locked, bindingRequired, loading, refresh, unlock }
}

let warmupInstalled = false
export function installMenuAccessWarmup() {
  if (warmupInstalled) return
  warmupInstalled = true
  watch(() => session.token, (token) => {
    // 登录及恢复会话时预取，正常切换页面只查内存。失败不缓存，点击时重新检查。
    if (token) void loadMenuAccess(request).catch(() => {})
  }, { immediate: true, flush: 'post' })
}

export function needsMenuCheck(url: string) {
  return !!session.token && isBusinessDestination(url)
}

export async function checkMenuAccess(url: string) {
  const token = session.token
  const revision = unlockNavigationRevision()
  const current = () => token === session.token && revision === unlockNavigationRevision()
  let config = cachedMenuAccess()
  if (!config || !menuVisualState.ready) {
    setMenuChecking(true)
    try {
      const [currentConfig] = await Promise.all([loadMenuAccess(request), menuVisuals.load(request)])
      config = currentConfig
    } finally {
      if (current()) setMenuChecking(false)
    }
  }
  if (!current()) throw new Error('页面已变化，请重新操作')
  if (!menuVisualState.ready) throw new Error(menuVisualState.error || '菜单加载失败，请重试')
  if (requiresBinding(url)) {
    const error = new Error('请先绑定对应账号')
    error.name = 'BindingRequiredError'
    throw error
  }
  const paths = lockedMenuPaths(url, config.menus, config.ids)
  for (const path of paths) {
    if (!isMenuUnlocked(path)) await requestUnlock(path, token)
    if (!current()) throw new Error('页面已变化，请重新操作')
  }
}

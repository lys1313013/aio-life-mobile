import { pushPage, resetPagePush } from './page-push.ts'
import { ACCOUNT_BINDINGS_PAGE } from './binding-route.ts'
import { reactive, ref, watch } from 'vue'
import { session } from './session.ts'
// #if defined(APP) || defined(WEB)
import { configurePageMotion } from './page-motion.ts'
// #endif

export const secondaryLock = reactive({ menuPath: '', token: '', visible: false, checking: false, verified: 0 })
const pending: Array<{ path: string; token: string; resolve: () => void; reject: (reason: Error) => void }> = []
let navigationRevision = 0
let lifecycleInstalled = false
const unlockedPaths = new Map<string, number>()
const unlockTimers = new Map<string, ReturnType<typeof setTimeout>>()
const unlockVersion = ref(0)
export function setMenuChecking(value: boolean) {
  secondaryLock.checking = value
}
export function isMenuUnlocked(path: string) {
  // 让展示在授权到期时重新求值。
  void unlockVersion.value
  return (unlockedPaths.get(path) || 0) > Date.now()
}
export function unlockNavigationRevision() { return navigationRevision }
function invalidateChecks() { navigationRevision++; cancelUnlock(); setMenuChecking(false) }
export function invalidateUnlocks() { resetPagePush(); invalidateChecks() }
function resumeNavigation(name: string, options: any) {
  // H5 生产编译按静态调用收集 uni API；动态 uni[name] 会在裁剪后丢失方法。
  switch (name) {
    case 'navigateTo': return uni.navigateTo(options)
    case 'redirectTo': return uni.redirectTo(options)
    case 'reLaunch': return uni.reLaunch(options)
    case 'switchTab': return uni.switchTab(options)
    case 'navigateBack': return uni.navigateBack(options)
  }
}
export function installUnlockLifecycle(needsCheck?: (url: string) => boolean, checkAccess?: (url: string) => Promise<void>) {
  if (lifecycleInstalled) return
  lifecycleInstalled = true
  let resuming = false
  for (const name of ['navigateTo', 'redirectTo', 'reLaunch', 'switchTab', 'navigateBack']) {
    uni.addInterceptor(name, { invoke: (options) => {
      if (resuming) {
        resuming = false
        // #if defined(APP) || defined(WEB)
        configurePageMotion(name, options)
        // #endif
        return
      }
      // pushPage 已在调用 navigateTo 前占用当前页，其他路由操作会取代这次跳转。
      if (name === 'navigateTo') invalidateChecks()
      else invalidateUnlocks()
      if (!options?.url || !needsCheck?.(options.url) || !checkAccess) {
        // #if defined(APP) || defined(WEB)
        configurePageMotion(name, options)
        // #endif
        return
      }
      const revision = navigationRevision
      checkAccess(options.url).then(() => {
        if (revision !== navigationRevision) return
        resuming = true
        try { resumeNavigation(name, options) } finally { resuming = false }
      }).catch((error) => {
        if (revision !== navigationRevision) return
        if (error.name === 'BindingRequiredError') {
          resetPagePush()
          pushPage({ url: ACCOUNT_BINDINGS_PAGE })
        }
        else if (error.message !== '已取消解锁') uni.showToast({ title: error.message || '菜单锁检查失败，请重试', icon: 'none' })
        const result = { errMsg: name + ':fail ' + error.message }
        options.fail?.(result)
        options.complete?.(result)
      })
      // 同步阻止原跳转；校验通过后仅恢复这一次操作。
      return false
    } })
  }
}

function next() {
  const first = pending[0]
  secondaryLock.menuPath = first?.path || ''
  secondaryLock.token = first?.token || ''
  secondaryLock.visible = !!first
}
export function requestUnlock(path: string, token: string): Promise<void> {
  if (!path.startsWith('/') || token !== session.token) return Promise.reject(new Error('登录状态已变化，请重试'))
  // 接口再次要求验证时，撤销此前的本地解锁记录。
  if (unlockedPaths.delete(path)) unlockVersion.value++
  return new Promise((resolve, reject) => {
    pending.push({ path, token, resolve, reject })
    if (!secondaryLock.visible) next()
  })
}
const unlockTtl = 29 * 60 * 1000

function rememberUnlock(path: string, expires: number) {
  const ttl = expires - Date.now()
  if (ttl <= 0) return
  const timer = unlockTimers.get(path)
  if (timer !== undefined) clearTimeout(timer)
  unlockedPaths.set(path, expires)
  unlockVersion.value++
  unlockTimers.set(path, setTimeout(() => {
    if (unlockedPaths.get(path) !== expires) return
    unlockTimers.delete(path)
    unlockedPaths.delete(path)
    unlockVersion.value++
  }, ttl))
}

function clearUnlocks() {
  for (const timer of unlockTimers.values()) clearTimeout(timer)
  unlockTimers.clear()
  unlockedPaths.clear()
  unlockVersion.value++
}

export function restoreMenuUnlocks(remaining: Map<string, number>, startedAt: number) {
  // 按发起查询时刻折算截止时间，扣除等待菜单树和网络传输的时间。
  // 等待期间刚完成的密码验证优先于旧快照。
  const recent = [...unlockedPaths].filter(([, expires]) => expires > startedAt + unlockTtl)
  clearUnlocks()
  for (const [path, ttl] of remaining) rememberUnlock(path, startedAt + Math.min(ttl, unlockTtl))
  for (const [path, expires] of recent) rememberUnlock(path, expires)
}

export function finishUnlock() {
  const path = secondaryLock.menuPath
  const token = secondaryLock.token
  if (token === session.token) {
    rememberUnlock(path, Date.now() + unlockTtl)
    secondaryLock.verified++
  }
  for (let i = pending.length - 1; i >= 0; i--) {
    if (pending[i].path === path && pending[i].token === token) {
      const [item] = pending.splice(i, 1)
      if (session.token === token) item.resolve()
      else item.reject(new Error('登录状态已变化，请重试'))
    }
  }
  next()
}
export function cancelUnlock() {
  for (const item of pending.splice(0)) item.reject(new Error('已取消解锁'))
  next()
}
watch(() => session.token, () => {
  clearUnlocks()
  invalidateUnlocks()
}, { flush: 'sync' })

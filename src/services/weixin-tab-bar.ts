import tabs from './tab-bar.generated.json'
// #ifdef MP-WEIXIN || APP-ANDROID
import { ref } from 'vue'

const readyTabs = new Set<string>()
// 所有入口共用防重入锁，只有发起切换的底栏需要更新忙碌状态。
type TabTransition = {
  source: string
  target: string
  timeout?: ReturnType<typeof setTimeout>
  cancelPanel?: () => void
  fail: () => void
  release: () => void
}
let pending: TabTransition | null = null

// 仅在菜单权限检查通过、即将执行切换时计时。停留在解锁弹窗不占用挂载时间。
export function beginTabTransition(target: string, cancelPanel?: () => void) {
  if (!pending || pending.target !== target || pending.timeout !== undefined) return
  pending.cancelPanel = cancelPanel
  pending.timeout = setTimeout(pending.fail, 8000)
}

export function cancelTabTransition() {
  const attempt = pending
  if (!attempt) return
  pending = null
  clearTimeout(attempt.timeout)
  attempt.release()
  attempt.cancelPanel?.()
}

export function leaveTabEntry(pagePath: string) {
  // 等待授权期间离开、或同窗切换中断时立即释放。原生跳转仍等目标页挂载。
  if (pending?.source === pagePath && (pending.timeout === undefined || pending.cancelPanel)) cancelTabTransition()
}

export function markTabReady(pagePath: string) {
  readyTabs.add(pagePath)
  if (pending?.target === pagePath && !pending.cancelPanel) cancelTabTransition()
}

export function forgetTab(pagePath: string) {
  readyTabs.delete(pagePath)
  if (pending?.target === pagePath || pending?.source === pagePath) cancelTabTransition()
}

export function useTabNavigation(pagePath: string) {
  const switching = ref(false)
  function switchTab(index: number) {
    const tab = tabs[index]
    if (!tab || pending || tab.pagePath === pagePath) return
    const target = tab.pagePath
    const cold = !readyTabs.has(target)
    const attempt: TabTransition = {
      source: pagePath, target, fail,
      release() { switching.value = false },
    }
    pending = attempt
    switching.value = true

    function fail() {
      if (pending !== attempt) return
      cancelTabTransition()
      // 取消解锁与权限错误已有菜单拦截器处理。
      if (attempt.timeout !== undefined) uni.showToast({ title: '切换失败，请重试', icon: 'none' })
    }

    // 直接走路由拦截和菜单锁。首次进入由目标页骨架反馈，页面壳挂载后解锁。
    uni.switchTab({
      url: '/' + target,
      fail,
      complete: () => {
        if (pending === attempt && (!cold || attempt.cancelPanel)) cancelTabTransition()
      },
    })
  }
  return { switching, switchTab }
}
// #endif

// 固定定位的悬浮按钮需要避让页面内底栏；弹窗使用整个视口，不扣除底栏。
export function isWeixinTabPage() {
  // #ifdef MP-WEIXIN
  const pages = getCurrentPages()
  const route = pages[pages.length - 1]?.route || ''
  return tabs.some(tab => tab.pagePath === route)
  // #endif
  // #ifndef MP-WEIXIN
  return false
  // #endif
}

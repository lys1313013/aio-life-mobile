import spacing from '../styles/spacing.json'
import tabs from './tab-bar.generated.json'
// #ifdef MP-WEIXIN
import { ref } from 'vue'

const readyTabs = new Set<string>()
const switching = ref(false)
let pending: { target: string; cold: boolean; timeout: ReturnType<typeof setTimeout> } | null = null

export function cancelTabTransition() {
  if (!pending) return
  const { cold, timeout } = pending
  pending = null
  clearTimeout(timeout)
  if (cold) uni.hideLoading({ noConflict: true, fail: () => {} })
  switching.value = false
}

export function markTabReady(pagePath: string) {
  readyTabs.add(pagePath)
  if (pending?.target === pagePath) cancelTabTransition()
}

export function forgetTab(pagePath: string) {
  readyTabs.delete(pagePath)
  if (pending?.target === pagePath) cancelTabTransition()
}

export function useTabNavigation(pagePath: string) {
  function switchTab(index: number) {
    const tab = tabs[index]
    if (!tab || pending || tab.pagePath === pagePath) return
    const target = tab.pagePath
    const cold = !readyTabs.has(target)
    const timeout = setTimeout(() => fail(), 8000)
    const attempt = { target, cold, timeout }
    pending = attempt
    switching.value = true

    function fail() {
      if (pending !== attempt) return
      cancelTabTransition()
      uni.showToast({ title: '切换失败，请重试', icon: 'none' })
    }

    function navigate() {
      if (pending !== attempt) return
      uni.switchTab({
        url: '/' + target,
        fail,
        complete: () => {
          if (!cold && pending === attempt) cancelTabTransition()
        },
      })
    }

    // 在源页面先显示宿主提示。冷切换等目标页 ready，已缓存页面直接切换。
    if (cold) uni.showLoading({ title: '正在打开', mask: true, complete: navigate })
    else navigate()
  }
  return { switching, switchTab }
}
// #endif

// 固定定位的悬浮按钮需要避让页面内底栏；弹窗使用整个视口，不扣除底栏。
export function tabBarInset() {
  // #ifdef MP-WEIXIN
  const pages = getCurrentPages()
  const route = pages[pages.length - 1]?.route || ''
  return tabs.some(tab => tab.pagePath === route) ? spacing.tabBarHeight : 0
  // #endif
  // #ifndef MP-WEIXIN
  return 0
  // #endif
}

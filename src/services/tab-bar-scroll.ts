import { ref, type Ref } from 'vue'
import spacing from '../styles/spacing.json'
// #ifdef MP-WEIXIN
import { provide } from 'vue'
import { onReady, onResize } from '@dcloudio/uni-app'
import { weixinTabSafeBottom } from './navigation-layout.ts'
const tabSelection = ref(-1)
// #endif
// #ifdef WEB
import { nextTick, onMounted, watch } from 'vue'
import { isDark } from './theme.ts'
// #endif
// #ifdef WEB || MP-WEIXIN
import { onHide, onShow } from '@dcloudio/uni-app'
import { tabBarHeight } from './navigation-layout.ts'
import tabs from './tab-bar.generated.json'

function routeIndex() {
  const pages = getCurrentPages()
  const route = pages[pages.length - 1]?.route
  return tabs.findIndex(tab => tab.pagePath === route)
}
// #endif

// 热更新可能只重建当前页，四个入口仍需订阅同一个收放状态。
function sharedTabCompact(): Ref<boolean> {
  // #ifdef WEB
  if (import.meta.hot) return import.meta.hot.data.tabCompact ??= ref(false)
  // #endif
  return ref(false)
}
const tabCompact = sharedTabCompact()

// 每页只记录自己的滚动位置和转向点，重新显示时从当前位置开始累计位移。
export function createTabScrollState() {
  let anchor = 0
  let top = 0
  function resume() { anchor = top }
  function update(offset: number, compact: boolean) {
    if (!Number.isFinite(offset)) return compact
    top = Math.max(0, offset)
    if (compact) {
      anchor = Math.max(anchor, top)
      // 新页面可能直接上报 scrollTop=0，只有从内容区滚回顶部才展开。
      if ((anchor > spacing.detail && top <= spacing.detail) || anchor - top >= spacing.page) {
        anchor = top
        return false
      }
    } else {
      anchor = Math.min(anchor, top)
      if (top - anchor >= spacing.page * 2) {
        anchor = top
        return true
      }
    }
    return compact
  }
  return { resume, update }
}

// #ifdef WEB
function activateTabLink(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.repeat) return
  const item = event.currentTarget as HTMLElement
  const box = item.getBoundingClientRect()
  // 被弹窗覆盖时，键盘和触摸遵循同样的命中规则。
  if (item.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))) item.click()
}

// H5 原生栏由 uni-app 持有。只为已显示的原生菜单补充外观和可访问状态，
// 点击、路由、权限检查及图标切换继续走原生 tabBar。
function syncWebTabBar() {
  const index = routeIndex()
  const bar = document.querySelector<HTMLElement>('.uni-tabbar')
  if (!bar || index < 0) return
  bar.setAttribute('role', 'navigation')
  bar.setAttribute('aria-label', '底部导航')
  bar.classList.toggle('aio-tab-compact', tabCompact.value)
  bar.classList.toggle('aio-tab-dark', isDark.value)
  bar.style.setProperty('--aio-tab-count', String(tabs.length))
  bar.style.setProperty('--aio-tab-index', String(index))
  bar.querySelectorAll<HTMLElement>('.uni-tabbar__item').forEach((item, i) => {
    item.setAttribute('role', 'link')
    item.setAttribute('aria-label', tabs[i].text)
    item.setAttribute('aria-current', i === index ? 'page' : 'false')
    item.tabIndex = 0
    item.addEventListener('keydown', activateTabLink)
  })
}
// #endif

export function useTabBarScroll() {
  // #ifdef WEB || MP-WEIXIN
  const scroll = createTabScrollState()
  let visible = true
  // #endif
  // #ifdef MP-WEIXIN
  // 缓存的底栏也停在最近显示的菜单项。新底栏先绘制这个起点，再滑向当前路由。
  provide('tabSelection', tabSelection)
  let ready = false
  function syncSelection() {
    const index = routeIndex()
    if (index >= 0) tabSelection.value = index
  }
  onReady(() => {
    ready = true
    if (visible) syncSelection()
  })
  // 只让底栏订阅尺寸，滚动收放不经过四个业务页和页面插槽。
  provide('tabCompact', tabCompact)
  const safeBottom = ref(weixinTabSafeBottom(uni.getWindowInfo(), spacing))
  function updateSafeBottom() {
    safeBottom.value = weixinTabSafeBottom(uni.getWindowInfo(), spacing)
  }
  provide('tabSafeBottom', safeBottom)
  onResize(updateSafeBottom)
  // #endif
  // #ifdef WEB
  const sync = () => { if (visible) syncWebTabBar() }
  onMounted(sync)
  watch(isDark, sync, { flush: 'post' })
  watch(tabCompact, compact => {
    if (visible) document.querySelector('.uni-tabbar')?.classList.toggle('aio-tab-compact', compact)
  })
  // #endif
  // #ifdef WEB || MP-WEIXIN
  onShow(() => {
    visible = true
    scroll.resume()
    // #ifdef WEB
    nextTick(sync)
    // #endif
    // #ifdef MP-WEIXIN
    updateSafeBottom()
    if (ready || tabSelection.value < 0) syncSelection()
    // #endif
  })
  onHide(() => { visible = false })
  // #endif
  function onTabScroll(event) {
    // #ifdef WEB || MP-WEIXIN
    if (visible) tabCompact.value = scroll.update(event.detail.scrollTop, tabCompact.value)
    // #endif
  }
  function onTabPull(event) {
    // #ifdef WEB || MP-WEIXIN
    // “我”等短页面没有可滚动距离，手指主动下拉仍可展开底栏。
    if (visible && event.detail.dy >= spacing.page) tabCompact.value = false
    // #endif
  }
  // 拖动时的下边缘以可见底栏的上沿为准，App 的原生栏已在页面视口之外。
  function tabBarInset() {
    // #ifdef WEB || MP-WEIXIN
    const info = uni.getWindowInfo()
    const height = tabBarHeight(info, spacing, tabCompact.value)
    // #ifdef MP-WEIXIN
    return height + safeBottom.value
    // #endif
    // #ifdef WEB
    return height + (info.safeAreaInsets?.bottom || 0)
    // #endif
    // #endif
    // #ifdef APP
    return 0
    // #endif
  }
  return { onTabScroll, onTabPull, tabBarInset }
}

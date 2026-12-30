import { nextTick, ref, type Ref } from 'vue'
import spacing from '../styles/spacing.json'
// #ifdef MP-WEIXIN || APP
import { provide } from 'vue'
// #endif
// #ifdef APP-ANDROID
import { provideAndroidTabBar } from './android-tab-bar.ts'
// #endif
// #ifdef MP-WEIXIN
import { weixinTabSafeBottom } from './navigation-layout.ts'
// #endif
// #ifdef WEB
import { onMounted } from 'vue'
// #endif
// #ifdef WEB || APP-IOS
import { watch } from 'vue'
import { isDark } from './theme.ts'
// #endif
// #ifdef APP-IOS
import { iosTabSafeArea, updateIOSTabs } from './ios-vertical-tabs.ts'
import { useIOSSafeAreaChange } from './window-resize.ts'
import { setTabBarScale } from '../uni_modules/aio-tab-bar'
// #endif
// #ifdef WEB || MP-WEIXIN || APP-IOS
import { tabBarHeight } from './navigation-layout.ts'
// #endif
// #ifdef WEB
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

type WindowSize = { windowWidth: number; windowHeight: number }

export function useTabBarScroll(tab: {
  initial: boolean
  pagePath: string
  onShow: (run: () => void) => void
  onHide: (run: () => void) => void
  onReady: (run: () => void) => void
  onResize: (run: (event?: { size?: WindowSize }) => void) => void
}) {
  // #ifdef WEB || MP-WEIXIN || APP-ANDROID
  const scroll = createTabScrollState()
  let visible = tab.initial
  // #endif
  // #ifdef MP-WEIXIN || APP-ANDROID
  // 只让底栏订阅尺寸，滚动收放不经过四个业务页和页面插槽。
  provide('tabCompact', tabCompact)
  // #endif
  // #ifdef APP-ANDROID
  const appBar = provideAndroidTabBar(tab, tabCompact)
  // #endif
  // #ifdef APP-IOS
  // 液态玻璃栏在页面内悬浮。只有 UniPage 的安全区包含整条底栏，
  // getWindowInfo 仅包含系统手势区，不能再把两者相加。
  const iosBottom = ref(0)
  const iosLeft = ref(0)
  const iosRight = ref(0)
  const device = uni.getDeviceInfo()
  const glassPad = device.deviceType === 'pad' && parseInt(device.osVersion, 10) >= 26
  const supportsVerticalTabs = device.deviceType === 'phone' && parseFloat(device.osVersion) >= 27.1
  let modalCount = 0
  let visible = tab.initial
  let hidden = false
  function updateBar() {
    const hide = visible && modalCount > 0
    if (supportsVerticalTabs) {
      hidden = hide
      updateIOSTabs({ path: tab.pagePath, modal: hide, dark: isDark.value, measure: measureInset }, visible)
      return
    }
    if (hide === hidden) return
    hidden = hide
    if (hide) uni.hideTabBar({ animation: false })
    else uni.showTabBar({ animation: false, success: measureInset })
  }
  // UITabBar 在页面的原生视图上层。由当前页统一收放，关闭嵌套弹窗时不能提前恢复。
  provide('iosTabModal', () => {
    modalCount++
    updateBar()
    return () => {
      modalCount--
      nextTick(updateBar)
    }
  })
  function readPageInset() {
    const pages = getCurrentPages()
    const page = pages[pages.length - 1]
    if (page && page.route === tab.pagePath) {
      // 从分屏合回外屏时 Vapor 可能保留旧的 env 值，显式同步页面两侧的安全区。
      const safe = iosTabSafeArea(tab.pagePath, page.safeAreaInsets)
      iosLeft.value = safe?.left ?? 0
      iosRight.value = safe?.right ?? 0
      if (hidden) return
      const bottom = Math.max(0, page.safeAreaInsets?.bottom ?? 0)
      if (!glassPad) { iosBottom.value = bottom; return }
      // 原生栏使用系统图标和字体，按既有平板与手机高度之比整体缩放。
      // 图层以中点为基准，额外占用的上方空间只有高度差的一半。
      const size = { windowWidth: page.width, windowHeight: page.height }
      const scale = tabBarHeight(size, spacing) / spacing.tabBarHeight
      setTabBarScale(scale)
      iosBottom.value = Math.ceil(bottom * (1 + scale) / 2)
    }
  }
  function measureInset() {
    readPageInset()
    nextTick(readPageInset)
  }
  if (supportsVerticalTabs) {
    watch(isDark, () => { if (visible) updateBar() })
    tab.onReady(() => { if (visible) updateBar() })
  }
  tab.onReady(measureInset)
  tab.onShow(() => { visible = true; updateBar(); measureInset() })
  tab.onHide(() => { visible = false; updateBar() })
  tab.onResize(measureInset)
  useIOSSafeAreaChange(readPageInset)
  // #endif
  // #ifdef MP-WEIXIN
  const safeBottom = ref(weixinTabSafeBottom(uni.getWindowInfo(), spacing))
  function updateSafeBottom(size?: WindowSize) {
    const info = uni.getWindowInfo()
    if (size && (size.windowWidth !== info.windowWidth || size.windowHeight !== info.windowHeight)) return
    safeBottom.value = weixinTabSafeBottom(info, spacing, safeBottom.value)
  }
  provide('tabSafeBottom', safeBottom)
  tab.onResize(event => {
    updateSafeBottom(event?.size)
    // 视图更新后再核对一次。快速连转时上一方向的回调不能覆盖当前窗口。
    nextTick(() => updateSafeBottom(event?.size))
  })
  // #endif
  // #ifdef WEB
  const sync = () => { if (visible) syncWebTabBar() }
  onMounted(sync)
  watch(isDark, sync, { flush: 'post' })
  watch(tabCompact, compact => {
    if (visible) document.querySelector('.uni-tabbar')?.classList.toggle('aio-tab-compact', compact)
  })
  // #endif
  // #ifdef WEB || MP-WEIXIN || APP-ANDROID
  tab.onShow(() => {
    visible = true
    scroll.resume()
    // #ifdef WEB
    nextTick(sync)
    // #endif
    // #ifdef MP-WEIXIN
    updateSafeBottom()
    // #endif
  })
  tab.onHide(() => { visible = false })
  // #endif
  function onTabScroll(event) {
    // #ifdef WEB || MP-WEIXIN || APP-ANDROID
    if (visible) tabCompact.value = scroll.update(event.detail.scrollTop, tabCompact.value)
    // #endif
  }
  function onTabPull(event) {
    // #ifdef WEB || MP-WEIXIN || APP-ANDROID
    // “我”等短页面没有可滚动距离，手指主动下拉仍可展开底栏。
    if (visible && event.detail.dy >= spacing.page) tabCompact.value = false
    // #endif
  }
  // 固定的滚动范围与时间轴高度不随胶囊收放变化，拖动则跟随可见上沿。
  function tabContentStyle() {
    // #ifdef APP-IOS
    // 弹窗暂时隐藏原生底栏时保持原有滚动范围。
    return {
      paddingLeft: (spacing.page + iosLeft.value) + 'px',
      paddingRight: (spacing.page + iosRight.value) + 'px',
      paddingBottom: iosBottom.value > 0 ? (iosBottom.value + spacing.page) + 'px' : undefined,
    }
    // #endif
    // #ifdef APP-ANDROID
    if (appBar.visible.value) return { paddingBottom: appBar.expanded.value.contentBottom + 'px' }
    // #endif
    return {}
  }
  function appTabInset() {
    // #ifdef APP-IOS
    return iosBottom.value
    // #endif
    // #ifdef APP-ANDROID
    if (appBar.visible.value) return appBar.expanded.value.inset
    // #endif
    return 0
  }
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
    // #ifdef APP-ANDROID
    if (appBar.visible.value) return appBar.layout.value.dragInset
    // #endif
    return appTabInset()
    // #endif
  }
  return { onTabScroll, onTabPull, tabBarInset, tabContentStyle, appTabInset }
}

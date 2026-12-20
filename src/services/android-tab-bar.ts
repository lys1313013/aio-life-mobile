import { computed, inject, nextTick, provide, ref, type Ref } from 'vue'
import spacing from '../styles/spacing.json'
import { tabBarHeight, weixinWindowBottom } from './navigation-layout.ts'

// 取窗口内实际占用的手势区。系统已经从窗口扣除的导航条不再重复预留。
export function androidTabLayout(info, compact: boolean) {
  const safe = weixinWindowBottom(info) ?? 0
  const expanded = tabBarHeight(info, spacing)
  const tablet = expanded === spacing.tabBarTabletHeight
  const max = tablet ? spacing.tabBarTabletMax : spacing.tabBarMax
  const available = Math.max(0, info.windowWidth - 2 * spacing.page)
  const normal = Math.min(max, info.windowWidth * spacing.tabBarWidthRatio)
  const width = Math.round(Math.min(available, Math.max(spacing.tabBarMin, compact ? normal * spacing.tabBarCompactRatio : normal)))
  const height = tabBarHeight(info, spacing, compact)
  const icon = tablet ? (compact ? spacing.tabBarTabletCompactIcon : spacing.tabBarTabletIcon)
    : (compact ? spacing.tabBarCompactIcon : spacing.tabBarIcon)
  return {
    tablet, inset: expanded + safe, dragInset: height + safe,
    contentBottom: tabBarHeight(info, spacing, true) + safe + spacing.inline,
    frame: {
      width: width + 'px', height: (height - spacing.tabBarBottom) + 'px',
      bottom: (safe + spacing.tabBarBottom) + 'px',
    },
    icon: { width: icon + 'px', height: icon + 'px' },
  }
}

export function provideAndroidTabBar(tab, compact: Ref<boolean>) {
  const info = ref(uni.getWindowInfo())
  const visible = ref(false)
  const expanded = computed(() => androidTabLayout(info.value, false))
  const layout = computed(() => compact.value ? androidTabLayout(info.value, true) : expanded.value)
  function measure() {
    const size = uni.getWindowInfo()
    if (size.windowWidth > 0 && size.windowHeight > 0) info.value = size
  }
  let hiding = false
  function show() {
    if (hiding) return
    hiding = true
    // 只替换可见栏。保留 pages.json 的四个 tab 和原生页面缓存，隐藏失败时保留系统导航。
    uni.hideTabBar({
      animation: false,
      success() {
        measure()
        visible.value = true
        nextTick(measure)
      },
      fail() { visible.value = false },
      complete() { hiding = false },
    })
  }
  tab.onShow(show)
  tab.onReady(() => {
    if (visible.value) measure()
    else show()
  })
  tab.onResize(measure)
  const bar = { visible, layout, expanded }
  provide('androidTabBar', bar)
  return bar
}

export function useAndroidTabBar() {
  return inject<ReturnType<typeof provideAndroidTabBar>>('androidTabBar')!
}

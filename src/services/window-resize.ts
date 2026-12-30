import { onMounted, onUnmounted, ref } from 'vue'
import { onHide, onResize, onShow } from '@dcloudio/uni-app'

/** App 使用页面生命周期；组件销毁后停止分发，避免调用仅 Web/小程序提供的 API。 */
export function useWindowResize(callback: () => void) {
  // #ifdef APP
  let active = true
  function measure() { if (active) callback() }
  onResize(measure)
  // #ifdef APP-IOS
  useIOSSafeAreaChange(measure)
  // 原生 Tab 缓存的非当前页面收不到旋转通知，重新可见时复核窗口。
  onShow(measure)
  // #endif
  onUnmounted(() => { active = false })
  // #endif
  // #ifndef APP
  onMounted(() => uni.onWindowResize(callback))
  onUnmounted(() => uni.offWindowResize(callback))
  // #endif
}

// #ifdef APP-IOS
// iOS 宿主在安全区变化后通知。页面尺寸与安全区可能分两次更新。
export function useIOSSafeAreaChange(callback: () => void) {
  const event = 'aio-safe-area-change'
  let visible = true
  function update() { if (visible) callback() }
  onHide(() => { visible = false })
  onShow(() => { visible = true })
  uni.$on(event, update)
  onUnmounted(() => uni.$off(event, update))
}

// 由 iOS 构建快照引用。iPad 分屏以当前窗口为准，缓存页面返回时补测。
export function useIOSWindowWidth() {
  const width = ref(Math.floor(uni.getWindowInfo().windowWidth))
  function measure() {
    const next = Math.floor(uni.getWindowInfo().windowWidth)
    if (next > 0) width.value = next
  }
  useWindowResize(measure)
  return width
}
// #endif

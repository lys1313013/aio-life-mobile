import { onMounted, onUnmounted, ref } from 'vue'
import { onResize, onShow } from '@dcloudio/uni-app'

/** App 使用页面生命周期；组件销毁后停止分发，避免调用仅 Web/小程序提供的 API。 */
export function useWindowResize(callback: () => void) {
  // #ifdef APP
  let active = true
  onResize(() => { if (active) callback() })
  // #ifdef APP-IOS
  // 原生 Tab 缓存的非当前页面收不到旋转通知，重新可见时复核窗口。
  onShow(() => { if (active) callback() })
  // #endif
  onUnmounted(() => { active = false })
  // #endif
  // #ifndef APP
  onMounted(() => uni.onWindowResize(callback))
  onUnmounted(() => uni.offWindowResize(callback))
  // #endif
}

// #ifdef APP-IOS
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

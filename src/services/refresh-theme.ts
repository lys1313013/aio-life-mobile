import { computed, nextTick } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { isDark, refreshNativeTheme } from './theme.ts'

export function useRefreshTheme() {
  // #ifdef MP-WEIXIN
  // 每个页面单独注册闭包。复用同一个函数会让运行时复用首个实例的钩子，
  // reLaunch 卸载该实例后，新页面的加载和显示回调就不再执行。
  onLoad(() => refreshNativeTheme())
  onShow(() => refreshNativeTheme())
  // #endif
  // #ifndef MP-WEIXIN
  onShow(() => nextTick(refreshNativeTheme))
  // #endif
  return computed(() => (isDark.value ? 'white' : 'black'))
}

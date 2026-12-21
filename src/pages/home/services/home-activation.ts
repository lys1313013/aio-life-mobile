// #ifdef MP-WEIXIN
import { inject, onBeforeUnmount } from 'vue'
import type { HomeRead } from './home-priority.ts'
// #endif

// 只有首页的自动激活经过调度。独立页面、下拉刷新和用户操作仍按原路径读取。
export function useHomeActivation(key: string, read: () => Promise<unknown>, usable: () => boolean) {
  // #ifdef MP-WEIXIN
  const enqueue = inject<((key: string, run: HomeRead) => Promise<void>) | null>('home-activation', null)
  if (enqueue) {
    let version = 0
    onBeforeUnmount(() => { version++ })
    return () => {
      const current = ++version
      void enqueue(key, async () => {
        if (current !== version) return false
        await read()
        return current === version && usable()
      })
    }
  }
  // #endif
  return () => void read()
}

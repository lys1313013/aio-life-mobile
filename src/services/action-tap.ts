import { onBeforeUnmount, type Ref } from 'vue'
import { isPageReturning } from './page-back.ts'

// 每个操作按钮独立计时。覆盖首击后视图还没更新、请求已快速完成的间隙。
// 慢请求仍由业务方法在第一次 await 前按表单或记录 ID 占用。
const repeatInterval = 400
export function useActionTap(blocked?: Ref<boolean>) {
  let active = true
  let lastTap = -Infinity
  let timer: ReturnType<typeof setTimeout> | undefined
  onBeforeUnmount(() => {
    active = false
    clearTimeout(timer)
  })
  return () => {
    const now = Date.now()
    if (!active || now - lastTap < repeatInterval || isPageReturning()) return false
    lastTap = now
    if (blocked) {
      blocked.value = true
      clearTimeout(timer)
      timer = setTimeout(() => { blocked.value = false }, repeatInterval)
    }
    return true
  }
}

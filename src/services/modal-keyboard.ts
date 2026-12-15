import { ref } from 'vue'

// 微信的键盘属于窗口。分类等子弹窗关闭时，不能注销编辑器仍在使用的监听。
export const modalKeyboardHeight = ref(0)
let count = 0
let iosFocusOwners = 0
let pending: ReturnType<typeof setTimeout> | null = null
let pendingHeight = 0

function cancelPending() {
  if (pending !== null) clearTimeout(pending)
  pending = null
  pendingHeight = 0
}

export function updateModalKeyboard({ height, duration }: { height: number; duration?: number }) {
  if (!count || !Number.isFinite(height) || height < 0) return
  if (pending !== null && pendingHeight === height) return
  cancelPending()
  if (height === modalKeyboardHeight.value) return
  // iOS 原生 textarea 还在获得焦点时缩小父级 scroll-view，可能导致立即失焦。
  // 同一次弹起的 focus、组件和窗口通知合并到动画结束，收起则取消未完成的上移。
  if (iosFocusOwners > 0 && height > 0 && !modalKeyboardHeight.value) {
    pendingHeight = height
    pending = setTimeout(() => {
      pending = null
      modalKeyboardHeight.value = height
    }, duration && duration > 0 ? duration : 250)
  } else {
    modalKeyboardHeight.value = height
  }
}

export function registerModalKeyboard(managesFocus: boolean) {
  const deferFocus = managesFocus && uni.getDeviceInfo().platform === 'ios'
  if (deferFocus) iosFocusOwners++
  if (++count === 1) uni.onKeyboardHeightChange(updateModalKeyboard)
  let released = false
  return () => {
    if (released) return
    released = true
    if (deferFocus && --iosFocusOwners === 0) cancelPending()
    if (--count === 0) {
      uni.offKeyboardHeightChange(updateModalKeyboard)
      modalKeyboardHeight.value = 0
    }
  }
}

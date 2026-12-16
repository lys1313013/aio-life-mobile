import { ref, type ComponentPublicInstance } from 'vue'

export type ModalInputFocus = (
  owner: ComponentPublicInstance | null | undefined,
  selector: string,
  detail?: { height?: number; duration?: number },
) => void

// 微信的键盘属于窗口。分类等子弹窗关闭时，不能注销编辑器仍在使用的监听。
export const modalKeyboardHeight = ref(0)
let count = 0
let ios = false
let pending: ReturnType<typeof setTimeout> | null = null
let pendingHeight = 0

function cancelPending() {
  if (pending !== null) clearTimeout(pending)
  pending = null
}

export function updateModalKeyboard({ height, duration }: { height: number; duration?: number }) {
  if (!count || !Number.isFinite(height) || height < 0) return
  // iOS 原生输入框获得焦点时，改变父级布局可能立即失焦。以首次通知为动画起点，
  // 候选栏、组件和窗口的后续通知只更新最终高度，避免反复推迟布局。
  if (ios && height > 0 && !modalKeyboardHeight.value) {
    pendingHeight = height
    if (pending !== null) return
    pending = setTimeout(() => {
      pending = null
      modalKeyboardHeight.value = pendingHeight
    }, duration && duration > 0 ? duration : 250)
    return
  }
  cancelPending()
  modalKeyboardHeight.value = height
}

export function registerModalKeyboard() {
  if (++count === 1) {
    ios = uni.getDeviceInfo().platform === 'ios'
    uni.onKeyboardHeightChange(updateModalKeyboard)
  }
  let released = false
  function release() {
    if (released) return
    released = true
    if (--count === 0) {
      uni.offKeyboardHeightChange(updateModalKeyboard)
      cancelPending()
      modalKeyboardHeight.value = 0
    }
  }
  return { ios, release }
}

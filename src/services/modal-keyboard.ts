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
let focusedModal: object | null = null
let blurTimer: ReturnType<typeof setTimeout> | null = null
const iosAnimationMs = 250

function cancelPending() {
  if (pending !== null) clearTimeout(pending)
  pending = null
  pendingHeight = 0
}

function cancelBlur() {
  if (blurTimer !== null) clearTimeout(blurTimer)
  blurTimer = null
}

export function updateModalKeyboard({ height, duration }: { height: number; duration?: number }) {
  if (!count || !Number.isFinite(height) || height < 0) return
  // 收起期间仍可能收到上一个输入框的正高度。原生归零通知始终立即生效。
  if (blurTimer !== null && height > 0) return
  // iOS 原生输入框获得焦点时，改变父级布局可能立即失焦。以首次通知为动画起点，
  // 候选栏、组件和窗口的后续通知只更新最终高度，避免反复推迟布局。
  if (ios && height > 0 && !modalKeyboardHeight.value) {
    pendingHeight = height
    if (pending !== null) return
    pending = setTimeout(() => {
      pending = null
      if (blurTimer !== null) return
      modalKeyboardHeight.value = pendingHeight
      pendingHeight = 0
    }, duration && duration > 0 ? duration : iosAnimationMs)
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
  const modal = {}
  function focus() {
    if (!ios || released) return
    cancelBlur()
    focusedModal = modal
    // 弹起动画恰好结束在两个字段之间，微信未必会为新字段再发高度。
    if (pending === null && pendingHeight > 0) updateModalKeyboard({ height: pendingHeight })
  }
  function blur() {
    if (focusedModal !== modal) return
    focusedModal = null
    // iOS 失焦或直接卸载带焦点的子弹窗时可能没有高度归零事件。
    // 给字段切换留出一次动画时间，新焦点会取消本次恢复。
    blurTimer = setTimeout(() => {
      blurTimer = null
      cancelPending()
      modalKeyboardHeight.value = 0
    }, iosAnimationMs)
  }
  function release() {
    if (released) return
    released = true
    blur()
    if (--count === 0) {
      uni.offKeyboardHeightChange(updateModalKeyboard)
      cancelPending()
      cancelBlur()
      modalKeyboardHeight.value = 0
    }
  }
  return { ios, focus, blur, release }
}

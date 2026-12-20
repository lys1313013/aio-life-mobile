// #ifdef MP-WEIXIN || APP-ANDROID
import { getCurrentInstance, inject, onUnmounted, provide, ref } from 'vue'
import { onHide, onShow } from '@dcloudio/uni-app'

// 同一窗口只有一个键盘。只让可见页面最上层弹窗响应，页面隐藏时撤下。
type KeyboardLayer = {
  // #ifdef MP-WEIXIN
  touch: (input: object) => void
  focus: (input: object, height: number, edge: string) => void
  blur: (input: object) => void
  change: (height: number) => void
  // #endif
  clear: () => void
}
type ModalPage = { layers: KeyboardLayer[]; visible: boolean }
const pages = new WeakMap<object, ModalPage>()
let activePage: ModalPage | null = null
function top() {
  const layers = activePage?.layers
  return layers?.[layers.length - 1]
}
// #ifdef MP-WEIXIN
function keyboardChanged(event: { height: number }) {
  if (Number.isFinite(event.height) && event.height >= 0) top()?.change(event.height)
}
// #endif
function activate(page: ModalPage | null) {
  if (activePage === page) return
  top()?.clear()
  // #ifdef MP-WEIXIN
  if (page && !activePage) uni.onKeyboardHeightChange(keyboardChanged)
  if (!page && activePage) uni.offKeyboardHeightChange(keyboardChanged)
  // #endif
  activePage = page
}
// 同一页反复开关弹窗只登记一组页面生命周期。
function modalPage() {
  const root = getCurrentInstance()!.root
  const existing = pages.get(root)
  if (existing) return existing
  const page: ModalPage = { layers: [], visible: true }
  pages.set(root, page)
  onShow(() => {
    page.visible = true
    if (page.layers.length) activate(page)
  })
  onHide(() => {
    page.visible = false
    if (activePage === page) activate(null)
  })
  return page
}

function registerLayer(layer: KeyboardLayer) {
  const page = modalPage()
  if (page.visible) {
    activate(page)
    top()?.clear()
  }
  page.layers.push(layer)
  onUnmounted(() => {
    layer.clear()
    page.layers.splice(page.layers.indexOf(layer), 1)
    if (activePage === page && !page.layers.length) activate(null)
  })
}
// #endif

// #ifdef APP-ANDROID
// 保留 App 按监听编号释放的方式，只过滤原生窗口广播给下层弹窗的高度。
export function useAndroidKeyboardLayer(clear: () => void) {
  const layer = { clear }
  registerLayer(layer)
  return () => top() === layer
}
// #endif

// #ifdef MP-WEIXIN
const focusGraceMs = 150
// 触摸和原生焦点回调可能跨过整段键盘动画，超时后丢弃未完成的切换。
const fieldTransferLimitMs = 1500
export function useModalKeyboard(busy?: () => boolean) {
  const height = ref(0)
  const edge = ref('')
  const fields: object[] = []
  provide('modal-keyboard-fields', fields)
  let focused: object | null = null
  let switchingTo: object | null = null
  // null 表示未收到高度。0 表示系统已通知收起，后到的 focus 不能当作键盘已经弹出。
  let pendingHeight: number | null = null
  let pendingClose: ReturnType<typeof setTimeout> | null = null

  function cancelClose() {
    if (pendingClose !== null) clearTimeout(pendingClose)
    pendingClose = null
    pendingHeight = null
    switchingTo = null
  }
  function clear() {
    cancelClose()
    height.value = 0
    focused = null
    edge.value = ''
  }
  function deferReset(delay = focusGraceMs) {
    if (pendingClose !== null) clearTimeout(pendingClose)
    pendingClose = setTimeout(() => {
      const closed = !focused || pendingHeight === 0
      cancelClose()
      if (!closed) return
      height.value = 0
      if (!focused) edge.value = ''
    }, delay)
  }
  // 只观察另一栏的触摸。微信可能先发零高度，再异步切换原生输入层。
  // 不改 focus，不阻止点击，手势取消且原字段仍聚焦时也不复位。
  function touch(input: object) {
    if (input === focused || busy?.()) return
    switchingTo = input
    deferReset(fieldTransferLimitMs)
  }
  function blur(input: object) {
    if (focused !== input) return
    if (!height.value) return clear()
    focused = null
    // 单独的 blur 不代表键盘已经收起。正常收起以高度归零为准。
    if (switchingTo === input) switchingTo = null
    if (!switchingTo) deferReset(edge.value === 'footer' && pendingHeight !== 0 ? fieldTransferLimitMs : focusGraceMs)
  }
  function focus(input: object, reported: number, target: string) {
    if (busy?.()) return
    focused = input
    edge.value = target
    const nextHeight = Number.isFinite(reported) && reported > 0 ? reported : pendingHeight
    if (nextHeight === 0 || (height.value && switchingTo === input && nextHeight === null)) return
    cancelClose()
    if (nextHeight !== null) height.value = nextHeight
  }
  function change(value: number) {
    if (busy?.()) return clear()
    if (!value) {
      // iOS 首次输入和换栏都可能先报零。保留当前布局和焦点，等真实收起或新高度。
      if (height.value) {
        if (!switchingTo && pendingHeight !== 0) deferReset()
        pendingHeight = 0
        return
      }
      if (pendingHeight !== null) cancelClose()
    } else if (switchingTo && switchingTo !== focused) {
      // 首次触摸只缓存高度，等 focus 确认。换栏时继续保护已经抬起的面板。
      pendingHeight = value
      if (height.value) height.value = value
    } else if (focused) {
      cancelClose()
      height.value = value
    } else {
      // 微信的高度通知可能先于 focus 到达。只暂存，未聚焦的弹窗不移动。
      pendingHeight = value
      deferReset(height.value && edge.value === 'footer' ? fieldTransferLimitMs : focusGraceMs)
    }
  }
  registerLayer({ touch, focus, blur, change, clear })
  return { height, edge }
}
// #endif

// 普通页面和其他平台保留原来的 adjust-position。弹窗只传首尾标记，不读取坐标。
export function useModalInput({ insideModal = true, adjustPosition = false, edge = 'end' } = {}) {
  // #ifdef MP-WEIXIN
  if (insideModal) {
    const input = {}
    const root = getCurrentInstance()!.root
    const fields = edge === 'auto' ? inject<object[] | null>('modal-keyboard-fields', null) : null
    fields?.push(input)
    function touch() {
      if (activePage && activePage === pages.get(root)) top()?.touch(input)
    }
    function focus(event?: { detail?: { height?: number } }) {
      if (!activePage || activePage !== pages.get(root)) return
      // 普通表单在聚焦时判断首尾，动态字段以当前列表为准。中间项保留手动滚动位置。
      let target = edge
      if (edge === 'auto') {
        target = ''
        if (fields?.[0] === input) target = 'start'
        else if (fields?.[fields.length - 1] === input) target = 'end'
      }
      top()?.focus(input, event?.detail?.height || 0, target)
    }
    const blur = () => top()?.blur(input)
    onUnmounted(() => {
      blur()
      if (fields) fields.splice(fields.indexOf(input), 1)
    })
    return { touch, focus, blur, adjustPosition: false, alwaysEmbed: true }
  }
  // #endif
  return { touch: () => {}, focus: () => {}, blur: () => {}, adjustPosition: !insideModal || adjustPosition, alwaysEmbed: false }
}

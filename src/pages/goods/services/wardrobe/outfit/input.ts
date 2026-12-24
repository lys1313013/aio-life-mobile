import type { Editor, Point } from './editor.ts'
import type { BoardRect } from './gestures.ts'
import type { Garment } from './model.ts'
import { getCurrentInstance, nextTick, onUnmounted, ref } from 'vue'
import { useWindowResize } from '../../../../../services/window-resize.ts'
import spacing from '../../../../../styles/spacing.json'
import { useGestures } from './gestures.ts'

function point(t: any): Point {
  return { x: t.clientX, y: t.clientY }
}
function points(e: any) {
  // 触点列表顺序可能变化，按标识固定双指方向，防止旋转跳变 180°。
  const touches = Array.from(e.touches as ArrayLike<{ identifier: number }>)
  return touches.sort((a, b) => a.identifier - b.identifier).map(point)
}

export function useOutfitInput(editor: Editor) {
  const instance = getCurrentInstance()
  const gestures = useGestures(editor)
  const state = gestures.state
  const side = ref(false)
  const size = ref(Math.min(440, uni.getWindowInfo().windowWidth - spacing.page * 2))
  const width = ref(uni.getWindowInfo().windowWidth)
  let box: BoardRect | null = null
  let measurement = 0
  let lastTouch = 0
  function cancel() {
    gestures.cancel()
    // #ifdef WEB
    releaseMouse()
    // #endif
  }
  async function measure() {
    const run = ++measurement
    await nextTick()
    if (!instance?.proxy) return
    uni
      .createSelectorQuery()
      .in(instance.proxy)
      .select('.outfit-workspace')
      .boundingClientRect(async (rect) => {
        if (!rect || Array.isArray(rect) || run !== measurement || rect.width <= 0) return
        const viewport = uni.getWindowInfo()
        const w = rect.width
        const h = viewport.windowHeight - rect.top - spacing.page - (viewport.safeAreaInsets?.bottom || 0)
        width.value = w
        side.value = w >= 900 || w > h * 1.16
        // 左侧两行工具。竖屏额外预留衣物标题、分类与第一行缩略图。
        const maxWidth = side.value ? Math.floor((w - spacing.section) * 0.51) : w
        const thumb = Math.min(110, (w - spacing.inline * 5) / 4)
        const toolbar = spacing.controlMin * (side.value ? 2 : 4)
        size.value = Math.floor(
          Math.min(
            maxWidth,
            Math.max(130, h - toolbar - (side.value ? 0 : thumb + spacing.controlMin) - spacing.inline),
          ),
        )
        await nextTick()
        if (!instance?.proxy || run !== measurement) return
        uni
          .createSelectorQuery()
          .in(instance.proxy)
          .select('#outfit-board')
          .boundingClientRect((r) => {
            if (run === measurement && r && !Array.isArray(r) && r.width > 0) box = r
          })
          .exec()
      })
      .exec()
  }
  function resize() {
    cancel()
    void measure()
  }
  useWindowResize(resize)
  function start(e: any, id = '') {
    lastTouch = Date.now()
    if (box && (id || e.touches.length > 1)) gestures.begin(id, points(e), box)
    else if (!id && e.touches.length === 1 && editor.selected) editor.chooseGroup('全部')
  }
  function move(e: any) {
    gestures.move(points(e))
  }
  function end(e: any) {
    lastTouch = Date.now()
    const t = e.changedTouches?.[0]
    if (t) gestures.end(point(t), points(e))
    else cancel()
  }
  function grab(e: any, item: Garment) {
    lastTouch = Date.now()
    if (e.touches.length !== 1 || !box) return cancel()
    gestures.grab(item, point(e.touches[0]), box, true)
  }
  function carry(e: any) {
    if (e.touches.length !== 1) return cancel()
    if (gestures.carry(point(e.touches[0]))) {
      // #ifdef WEB
      if (e.cancelable) e.preventDefault()
      // #endif
    }
  }
  function release(e: any) {
    lastTouch = Date.now()
    const t = e.changedTouches?.[0]
    if (t) gestures.release(point(t))
    else cancel()
  }
  // #ifdef WEB
  let clothing = false
  function mouseMove(e: MouseEvent) {
    if (clothing) gestures.carry(point(e))
    else gestures.move([point(e)])
  }
  function mouseUp(e: MouseEvent) {
    releaseMouse()
    if (clothing) gestures.release(point(e))
    else gestures.end(point(e))
  }
  function releaseMouse() {
    window.removeEventListener('mousemove', mouseMove)
    window.removeEventListener('mouseup', mouseUp)
    window.removeEventListener('blur', cancel)
  }
  // #endif
  function mouse(e: any, id: string, item?: Garment) {
    // #ifdef WEB
    if (!box || e.button !== 0 || Date.now() - lastTouch < 550) return
    e.preventDefault()
    clothing = !!item
    if (item) gestures.grab(item, point(e), box, false)
    else if (id) gestures.begin(id, [point(e)], box)
    else {
      editor.chooseGroup('全部')
      return
    }
    window.addEventListener('mousemove', mouseMove)
    window.addEventListener('mouseup', mouseUp)
    window.addEventListener('blur', cancel)
    // #endif
  }
  function tap(id: string) {
    if (gestures.clickAllowed(true)) editor.select(id)
  }
  function choose(item: Garment) {
    if (gestures.clickAllowed()) editor.choose(item)
  }
  onUnmounted(() => {
    measurement++
    cancel()
  })
  return {
    measure,
    cancel,
    start,
    move,
    end,
    grab,
    carry,
    release,
    mouse,
    tap,
    choose,
    side,
    size,
    width,
    state,
  }
}
export type OutfitInput = ReturnType<typeof useOutfitInput>

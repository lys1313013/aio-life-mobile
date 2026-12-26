import { ref } from 'vue'
import spacing from '../styles/spacing.json'

// 只从把手或标题起手。方向一旦判为横向或向上，本轮不再接管。
export function useFilterSheetDrag(enabled: () => boolean, close: () => void, interrupt: () => number) {
  const offset = ref(0)
  const dragging = ref(false)
  const interacted = ref(false)
  let origin: { id: number; x: number; y: number } | null = null
  let initial = 0

  function cancel() {
    origin = null
    dragging.value = false
    offset.value = 0
  }
  function start(event) {
    if (!enabled() || event.touches.length !== 1) return cancel()
    const point = event.touches[0]
    origin = { id: point.identifier, x: point.clientX, y: point.clientY }
  }
  function move(event) {
    if (!origin) return
    const point = event.touches[0]
    if (!enabled() || event.touches.length !== 1 || point.identifier !== origin.id) return cancel()
    const dx = Math.abs(point.clientX - origin.x)
    const dy = point.clientY - origin.y
    if (!dragging.value) {
      if (Math.max(dx, Math.abs(dy)) < spacing.detail) return
      if (dy <= dx) return cancel()
      initial = interrupt()
      interacted.value = true
      dragging.value = true
    }
    offset.value = Math.max(0, initial + dy)
  }
  function end(event) {
    if (!origin) return
    const point = event.changedTouches?.[0]
    if (!dragging.value || !enabled() || event.touches.length || point?.identifier !== origin.id) return cancel()
    const dy = point.clientY - origin.y
    if (dy < spacing.controlMin || dy <= Math.abs(point.clientX - origin.x)) return cancel()
    // 保留最后一帧，退出动画从这里接管，不能先回到原位。
    origin = null
    close()
  }
  return { offset, dragging, interacted, start, move, end, cancel }
}

export type FilterModal = { close: () => void; drag: ReturnType<typeof useFilterSheetDrag> }

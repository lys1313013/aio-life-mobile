import { computed, ref } from 'vue'
import { useWindowResize } from '../../../services/window-resize.ts'

export function useGoodsGrid() {
  const width = ref(uni.getWindowInfo().windowWidth)
  useWindowResize(() => { width.value = uni.getWindowInfo().windowWidth })
  // 与设备和衣橱的卡片列数一致。未占满的末行右侧可以容纳悬浮按钮。
  const columns = computed(() => width.value >= 1000 ? 4 : width.value >= 700 ? 3 : 2)
  function needsFloatingActionInset(count: number) {
    return count > 0 && count % columns.value === 0
  }
  return { columns, needsFloatingActionInset }
}

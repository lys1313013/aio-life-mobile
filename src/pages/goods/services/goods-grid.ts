import { computed, ref } from 'vue'
import { useWindowResize } from '../../../services/window-resize.ts'
import spacing from '../../../styles/spacing.json'

export function goodsCardWidth(columns: number) {
  return `calc((100% - ${spacing.section * (columns - 1)}px) / ${columns})`
}

export function useGoodsGrid() {
  const width = ref(uni.getWindowInfo().windowWidth)
  useWindowResize(() => { width.value = uni.getWindowInfo().windowWidth })
  const columns = computed(() => width.value >= 1000 ? 4 : width.value >= 700 ? 3 : 2)
  // 衣物与搭配使用等宽卡片，两列手机每行较矮，首屏多预留一行。
  const placeholderCount = computed(() => columns.value * (columns.value === 2 ? 3 : 2))
  // 等高网格可以按末行是否排满判断。设备瀑布流按最右列的实际高度避让。
  function needsFloatingActionInset(count: number) {
    return count > 0 && count % columns.value === 0
  }
  return { columns, width, placeholderCount, needsFloatingActionInset }
}

import { ref, watch, type Ref } from 'vue'
import { pagerItems, usePagerRange } from '../../../../services/list-blocks.ts'
import spacing from '../../../../styles/spacing.json'

// 每个分类单独保留物理偏移和已测高度。跨分类切换不缓存组件、图片或业务记录。
export function useWardrobeWindow(current: Ref<number>, columns: Ref<number>, width: Ref<number>, outfit = false) {
  const viewport = ref(uni.getWindowInfo().windowHeight)
  const restored = new Map<string, number>()
  const offsets = new Map<string, number>()
  const positions = ref<Record<string, number>>({})
  const headerHeights = ref<Record<string, number>>({})
  const heights = ref<Record<string, Record<number, { height: number; length: number }>>>({})
  const { mounted, settled } = usePagerRange(current)
  watch(width, () => { heights.value = {} })
  function clear() {
    restored.clear()
    offsets.clear()
    positions.value = {}
    headerHeights.value = {}
    heights.value = {}
    settled()
  }
  function resize(height: number) {
    if (height > 0) viewport.value = height
  }
  function scroll(key: string, top: number, height: number) {
    if (height > 0) viewport.value = height
    const offset = Math.max(0, top)
    offsets.set(key, offset)
    // 保留精确位置供重建时使用，滚动期间仅在移过缓冲区的一部分时重新计算。
    if (Math.abs((positions.value[key] || 0) - offset) >= viewport.value / 4 || !offset) {
      positions.value[key] = offset
    }
  }
  function measureHeader(key: string, height: number) {
    if (height > 0) headerHeights.value[key] = height
  }
  function measure(key: string, start: number, height: number, length: number) {
    if (!(height > 0)) return
    const sizes = heights.value[key] ||= {}
    if (sizes[start]?.length !== length || sizes[start]?.height !== height) sizes[start] = { height, length }
  }
  function grid<T>(key: string, index: number, rows: T[], hidden = false) {
    const visible = !hidden && mounted(index)
    if (!visible) restored.set(key, offsets.get(key) || 0)
    const blocks: { start: number; rows: T[] }[] = []
    const result = { mounted: visible, blocks, before: 0, after: 0, totalHeight: 0, scrollTop: restored.get(key) || 0 }
    if (!visible || !rows.length) return result
    const count = columns.value
    const size = count * 2
    const gap = spacing.section
    // 未进入过视口的块按图片比例和按钮最小高度占位，首块排版后按实测行高估算。
    const body = Math.min(width.value - 2 * spacing.page, spacing.contentMax)
    const card = (body - gap * (count - 1)) / count
    const estimate = outfit ? card + spacing.detail + spacing.controlMin
      : 2 * spacing.card + (card - 2 * spacing.card) * 0.75 + spacing.inline
        + spacing.controlMin
    const sizes = heights.value[key]
    const rowHeight = sizes?.[0]?.length === size ? (sizes[0].height - gap) / 2 : estimate
    const height = (start: number) => {
      const length = Math.min(size, rows.length - start)
      const measured = sizes?.[start]
      if (measured?.length === length) return measured.height
      const lines = Math.ceil(length / count)
      return lines * rowHeight + (lines - 1) * gap
    }
    let total = 0
    for (let start = 0; start < rows.length; start += size) total += height(start) + gap
    // 更新上下占位和卸载网格之间，滚动内容不能短暂收缩，避免原生容器把偏移钳回上一块。
    result.totalHeight = total - gap
    const view = viewport.value
    // 恢复滚动用整页偏移，计算可见衣物时扣除随列表滚动的统计卡和间距。
    const gridOffset = Math.max(0, (positions.value[key] || 0) - (headerHeights.value[key] || 0))
    const top = Math.min(gridOffset, Math.max(0, total - gap - view))
    const buffer = view * 0.65
    let y = 0
    for (let start = 0; start < rows.length; start += size) {
      const stride = height(start) + gap
      if (y + stride < top - buffer) result.before += stride
      else if (y > top + view + buffer) result.after += stride
      else blocks.push({ start, rows: rows.slice(start, start + size) })
      y += stride
    }
    return result
  }
  return { pagerItems, grid, mounted, scroll, resize, measureHeader, measure, settled, clear }
}

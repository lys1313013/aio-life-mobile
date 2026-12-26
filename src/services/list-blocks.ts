import { computed, onScopeDispose, provide, reactive, ref, watch, type Ref } from 'vue'

// 微信的 slot 即使隐藏，父页面仍会创建其中的卡片。让父页面同步移除已占位的行。
export function useListBlocks<Row extends object = { id?: string; name?: string }>(key?: (row: Row) => string | number) {
  // #ifdef MP-WEIXIN
  const hidden = reactive(new Set<string>())
  provide('hidden-list-blocks', hidden)
  // #endif
  // 网格分组大小须为所有支持列数的公倍数，避免分组边界出现半行。
  return <T extends Row>(rows: T[], size: number, group: string, limit = rows.length) => {
    const blocks: { id: string; start: number; rows: T[] }[] = []
    const end = Math.min(rows.length, limit)
    for (let start = 0; start < end; start += size) {
      const stop = Math.min(start + size, end)
      const first = rows[start]
      const firstKey = key ? key(first) : 'id' in first ? first.id : 'name' in first ? first.name : ''
      const id = group + ':' + start + ':' + (stop - start) + ':' + firstKey
      // #ifdef MP-WEIXIN
      if (hidden.has(id)) {
        blocks.push({ id, start, rows: [] })
        continue
      }
      // #endif
      blocks.push({ id, start, rows: rows.slice(start, stop) })
    }
    return blocks
  }
}

// 固定标签保留各页的表单和滚动状态。微信只传定位信息，行数据由页面自己的插槽渲染。
export function fixedPagerItems<T extends { label: string }>(pages: T[]) {
  // #ifdef MP-WEIXIN
  return pages.map(({ label }, index) => ({ id: label, slotName: 'pane-' + index }))
  // #endif
  // #ifndef MP-WEIXIN
  return pages
  // #endif
}

// swiper 保留全部滑块，但只挂载会经过的页面。滚动中不回写 scroll-top。
export function usePagerRange(current: Ref<number>) {
  const origin = ref<number | null>(null)
  let timer: ReturnType<typeof setTimeout>
  function settled() {
    clearTimeout(timer)
    origin.value = null
  }
  watch(current, (index, previous) => {
    if (Math.abs(index - previous) <= 1 && origin.value == null) return
    origin.value = previous
    clearTimeout(timer)
    // 与 CategoryPager 的动画兜底一致，动画被中断也要回收远页。
    timer = setTimeout(settled, 720)
  })
  onScopeDispose(() => clearTimeout(timer))
  function mounted(index: number) {
    const from = origin.value ?? current.value
    return index >= Math.min(from, current.value - 1) && index <= Math.max(from, current.value + 1)
  }
  return { mounted, settled }
}

// 微信作用域插槽会保留旧下标的内容。页面自己生成具名插槽，翻页器只接收定位数据。
export function pagerItems<T extends { id: string; mounted: boolean; scrollTop: number; slotName?: string }>(panes: T[]) {
  // #ifdef MP-WEIXIN
  return panes.map(({ id, mounted, scrollTop, slotName }) => ({ id, mounted, scrollTop, slotName }))
  // #endif
  // #ifndef MP-WEIXIN
  return panes
  // #endif
}

export function usePagerPanes<T>(pages: Ref<T[]>, current: Ref<number>, key: (page: T) => string) {
  const { mounted, settled } = usePagerRange(current)
  const offsets = new Map<string, number>()
  const restored = new Map<string, number>()
  function scroll(id: string, top: number) {
    offsets.set(id, Math.max(0, top))
  }
  const panes = computed(() => {
    const keys = new Set<string>()
    const result = pages.value.map((page, index) => {
      const id = key(page)
      keys.add(id)
      const visible = mounted(index)
      if (!visible) restored.set(id, offsets.get(id) || 0)
      return {
        ...page, id, mounted: visible, active: index === current.value, scrollTop: restored.get(id) || 0,
        // #ifdef MP-WEIXIN
        slotName: 'pane-' + index,
        // #endif
      }
    })
    for (const id of offsets.keys()) if (!keys.has(id)) offsets.delete(id)
    for (const id of restored.keys()) if (!keys.has(id)) restored.delete(id)
    return result
  })
  return { panes, pagerItems: computed(() => pagerItems(panes.value)), scroll, settled }
}

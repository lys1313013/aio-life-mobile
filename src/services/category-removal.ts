import { onHide, onResize, onUnload } from '@dcloudio/uni-app'
import { ref, shallowRef } from 'vue'

type Anchor = { left: number; top: number; width: number; height: number }

// 一个页面只展开一行。确认框由页面 fixed 插槽承载，避免被滑动行的裁切和位移影响。
export function useCategoryRemoval<T extends { id: string }>(canRemove: (item: T) => boolean, remove: (item: T) => Promise<void>) {
  const revealedId = ref('')
  const removal = shallowRef<{ item: T; anchor: Anchor; confirm: () => Promise<void> } | null>(null)
  function dismissRemoval() {
    removal.value = null
    revealedId.value = ''
  }
  function reveal(id: string) {
    removal.value = null
    revealedId.value = id
  }
  function askRemoval(item: T, anchor: Anchor) {
    if (revealedId.value !== item.id || !canRemove(item)) return
    if (removal.value?.item.id === item.id) return dismissRemoval()
    removal.value = { item, anchor, confirm: () => remove(item) }
  }
  onResize(dismissRemoval)
  onHide(dismissRemoval)
  onUnload(dismissRemoval)
  return { revealedId, removal, reveal, dismissRemoval, askRemoval }
}

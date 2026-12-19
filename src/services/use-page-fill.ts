import { getCurrentInstance, ref, shallowRef, watch } from 'vue'
import { onHide, onShow } from '@dcloudio/uni-app'
import spacing from '../styles/spacing.json'

// 首批记录不足一屏时不会触发滚动触底。每次列表更新后按实际高度判断是否再取一页。
export function usePageFill(getRows: () => unknown[], canLoad: () => boolean, loadMore: () => void) {
  const instance = getCurrentInstance()
  const visible = ref(true)
  // 菜单权限可能晚于列表返回。以 LoadMore 实际挂载为准，避免测量未展示的页面。
  const loadMoreRef = shallowRef<unknown>(null)
  onHide(() => { visible.value = false })
  onShow(() => { visible.value = true })
  watch([getRows, visible, loadMoreRef], ([rows], _, onCleanup) => {
    if (!loadMoreRef.value || !visible.value || !canLoad() || !instance?.proxy) return
    let current = true
    onCleanup(() => { current = false })
    uni.createSelectorQuery().in(instance.proxy).select('.ui-page-body').boundingClientRect(rect => {
      if (!current || !loadMoreRef.value || !visible.value || rows !== getRows() || !canLoad()) return
      if (!rect || Array.isArray(rect) || rect.height <= 0) return
      if (rect.height + spacing.page * 2 <= uni.getWindowInfo().windowHeight) loadMore()
    }).exec()
  }, { flush: 'post' })
  return loadMoreRef
}

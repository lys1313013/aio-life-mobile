import { computed, inject, provide, ref, type Ref } from 'vue'
import { useWindowResize } from '../../../services/window-resize.ts'
import spacing from '../../../styles/spacing.json'

export function goodsCardWidth(columns: number) {
  return `calc((100% - ${spacing.section * (columns - 1)}px) / ${columns})`
}

export function useGoodsGrid() {
  const width = ref(uni.getWindowInfo().windowWidth)
  useWindowResize(() => { width.value = uni.getWindowInfo().windowWidth })
  const columns = computed(() => width.value >= 1000 ? 4 : width.value >= 700 ? 3 : 2)
  provide('goods-photo-width', computed(() => {
    const body = Math.min(width.value, spacing.contentMax) - 2 * spacing.page
    return (body - spacing.section * (columns.value - 1)) / columns.value - 2 * spacing.card
  }))
  // 衣物与搭配使用等宽卡片，两列手机每行较矮，首屏多预留一行。
  const placeholderCount = computed(() => columns.value * (columns.value === 2 ? 3 : 2))
  // 等高网格可以按末行是否排满判断。设备和衣物瀑布流按最右列的实际高度避让。
  function needsFloatingActionInset(count: number) {
    return count > 0 && count % columns.value === 0
  }
  return { columns, width, placeholderCount, needsFloatingActionInset }
}

// 只收紧图片本身，让圆角贴合 aspectFit 的实图边缘，预览按钮仍覆盖整块区域。
export function useGoodsThumbnail(wardrobe = false) {
  const width = inject<Ref<number>>('goods-photo-width')!
  const ratio = ref(0)
  let height = wardrobe ? 0 : 150
  // #ifdef APP
  if (wardrobe) height = 160
  // #endif
  const frameStyle = height ? { height: height + 'px' } : {}
  const photoStyle = computed(() => {
    if (!ratio.value || width.value <= 0) return {}
    const frameRatio = height ? width.value / height : 4 / 3
    const w = Math.min(1, ratio.value / frameRatio) * 100
    const h = Math.min(1, frameRatio / ratio.value) * 100
    return { width: w + '%', height: h + '%', left: (100 - w) / 2 + '%', top: (100 - h) / 2 + '%' }
  })
  function setPhotoRatio(event: { detail: { width: number; height: number } }) {
    const { width, height } = event.detail
    ratio.value = width > 0 && height > 0 ? width / height : 0
    return ratio.value
  }
  return { frameStyle, photoStyle, setPhotoRatio }
}

// 微信连续快速触底时可能只有 scroll，没有第二次 scrolltolower。
// 第一次用原生通知记录底部位置，追加后滑到相同位置才补发，无需每帧查询布局。
export function createScrollLower(threshold = 50) {
  let top = 0, height = 0, reached = 0, bottom = 0
  function reset() {
    top = height = reached = bottom = 0
  }
  function scroll(event: {
    detail: { scrollTop: number; scrollHeight: number; deltaY?: number }
    currentTarget?: { clientHeight?: number }
  }) {
    const detail = event.detail
    // #ifdef WEB
    // H5 在 200ms 内会忽略再次触底，直接按实际滚动范围判断。
    const viewport = event.currentTarget?.clientHeight
    if (viewport && detail.scrollHeight) {
      if (detail.scrollTop + viewport + threshold < detail.scrollHeight) reached = 0
      else if ((detail.deltaY || 0) < 0 && reached !== detail.scrollHeight) {
        reached = detail.scrollHeight
        return true
      }
      return false
    }
    // #endif
    // #ifdef MP-WEIXIN
    const down = detail.scrollTop > top
    top = detail.scrollTop
    height = detail.scrollHeight
    if (!reached) return false
    if (height < reached || top <= 0 || (!down && height - top > bottom + threshold)) {
      reached = 0
      return false
    }
    // 排除回弹、取整和底部加载提示引起的小幅高度变化。
    if (!down || height <= reached + threshold || height - top > bottom + 1) return false
    reached = height
    return true
    // #endif
  }
  function lower() {
    if (height && reached === height) return false
    if (height > top && top > 0) {
      reached = height
      bottom = height - top
    }
    return true
  }
  return { reset, scroll, lower }
}

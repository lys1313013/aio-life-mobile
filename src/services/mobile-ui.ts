import spacing from '../styles/spacing.json'

// 纯逻辑，无平台或 DOM 依赖；状态交给调用方的 reactive 包装。
export function createLatestTask() {
  let generation = 0
  let active = true
  return {
    begin() { active = true; return ++generation },
    isCurrent(token) { return active && token === generation },
    invalidate() { active = false; generation++ },
  }
}

export function createAsyncAction(state = { loading: false, error: '' }) {
  return {
    state,
    async run(action) {
      if (state.loading) return { executed: false }
      state.loading = true
      state.error = ''
      try {
        const value = await action()
        return { executed: true, value }
      } catch (error) {
        state.error = error instanceof Error ? error.message : '操作失败，请重试'
        throw error
      } finally {
        state.loading = false
      }
    },
  }
}

export function pickerValue(kind, value, options = []) {
  if (kind === 'selector') return options[Number(value)] || ''
  return String(value == null ? '' : value)
}

// 与底栏使用同一平板断点，手机横屏仍使用居中确认框。
export function isPhoneLayout(info) {
  return Math.min(info.windowWidth, info.windowHeight) < spacing.tabBarTabletMinSide
}

// 独立浮层与弹窗内部网格都按面板实际可用宽度计算。Duo 的状态区可能只在一侧。
export function modalHorizontalBounds(info, maxWidth) {
  let start = spacing.overlayInline
  let end = info.windowWidth - spacing.overlayInline
  // #ifdef APP-IOS
  start += info.safeAreaInsets?.left || 0
  end -= info.safeAreaInsets?.right || 0
  // #endif
  const width = Math.max(0, Math.min(maxWidth, end - start))
  return { start, end, width }
}

export function modalAvailableHeight(visibleHeight, safeTop = 0, safeBottom = 0, verticalInset = spacing.overlayBlock) {
  return Math.max(80, visibleHeight - safeTop - safeBottom - verticalInset * 2)
}

// 所有筛选共用整层上限，按完整窗口计算，键盘弹出时只扣除实际遮挡。
export function filterPanelMaxHeight(windowHeight) {
  return Math.min(768, Math.floor(windowHeight * 8 / 10))
}

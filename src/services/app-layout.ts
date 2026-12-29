import { ref } from 'vue'
import { onResize, onShow } from '@dcloudio/uni-app'
import spacing from '../styles/spacing.json'
import { isDark, themePalette } from './theme.ts'

let app = false
// #ifdef APP
app = true
// #endif

// 卡片的 flex: 1 会留下 0% 的 flex-basis。指定列宽后必须同时恢复为 auto，
// 否则原生布局在 flex-grow 为 0 时只剩下左右内边距。
const fixedColumn = { flexBasis: 'auto', flexGrow: 0, flexShrink: 0 }

function gridColumn(columns: number, gap: number) {
  return { ...fixedColumn, width: `calc((100% - ${gap * (columns - 1)}px) / ${columns})` }
}

// 横向滚动时，百分比子项的参照是整条轨道。让视口始终能放下指定列数，
// 轨道宽度 = (视口宽度 + 列距) * 总列数 / 可见列数 - 列距，末列不留空。
export function appScrollColumns(length: number, visible: number, gapToken: keyof typeof spacing) {
  // #ifdef APP
  if (visible > 0 && length > 0) {
    const count = Math.max(visible, length)
    const gap = spacing[gapToken]
    const width = count === visible ? '100%' : `calc((${100 * count}% + ${gap * (count - visible)}px) / ${visible})`
    return { track: { ...fixedColumn, width }, cell: gridColumn(count, gap) }
  }
  // #endif
  return { track: {}, cell: {} }
}

/** 原生布局差异集中处理；Web/小程序继续使用现有 CSS。 */
export function useAppLayout() {
  const size = ref(app ? uni.getWindowInfo() : { windowWidth: 0, windowHeight: 0 })
  function refresh() { size.value = uni.getWindowInfo() }
  if (app) { onResize(refresh); onShow(refresh) }
  function gridColumns(columns: number, breakpoints: number[][], full = false) {
    let expanded = false
    for (const [width, count] of breakpoints) if (size.value.windowWidth >= width) { columns = count; expanded = true }
    return full && !expanded ? 1 : columns
  }
  function appGridItem(columns: number, gapToken: keyof typeof spacing, breakpoints: number[][] = [], full = false) {
    if (!app) return {}
    const gap = spacing[gapToken]
    columns = gridColumns(columns, breakpoints, full)
    return { ...gridColumn(columns, gap), marginBottom: `${gap}px` }
  }
  function appGridCell(index: number, length: number, columns: number, gapToken: keyof typeof spacing, breakpoints: number[][] = [], container: 'parent' | 'page' = 'parent') {
    if (!app) return {}
    columns = gridColumns(columns, breakpoints)
    const gap = spacing[gapToken]
    const column = index % columns
    const cell = gridColumn(columns, gap)
    // 页面等宽网格按列边界取整，避免 Vapor 把分数列宽累加后将末列挤到下一行。
    if (container === 'page' && size.value.windowWidth > 0) {
      let available = Math.floor(Math.min(size.value.windowWidth, spacing.contentMax)) - 2 * spacing.page - (columns - 1) * gap
      // #ifdef APP-IOS
      const safe = size.value.safeAreaInsets
      available -= (safe?.left || 0) + (safe?.right || 0)
      // #endif
      const width = Math.round((column + 1) * available / columns) - Math.round(column * available / columns)
      cell.width = Math.max(0, width) + 'px'
    }
    // #ifdef APP-ANDROID
    else if (columns > 2 && column === columns - 1) {
      // 嵌套网格不能从窗口宽度推算。每个满行的末列吃掉余宽，避免百分比累加
      // 时微小的误差触发换行。未排满的末行保持等宽和左对齐。
      cell.width = '0px'
      cell.flexGrow = 1
    }
    // #endif
    return {
      ...cell,
      marginRight: column < columns - 1 ? `${gap}px` : '0px',
      marginBottom: index - column + columns < length ? `${gap}px` : '0px',
    }
  }
  function appWidthBelow(width: number) {
    return app && size.value.windowWidth < width
  }
  function appViewport(fraction: number, property = 'height') {
    return app ? { [property]: `${Math.round(size.value.windowHeight * fraction)}px` } : {}
  }
  function appLedgerCell(first: boolean) {
    if (!app) return {}
    const periodWidth = size.value.windowWidth <= 360 ? 64 : 72
    return { ...fixedColumn, width: first ? `${periodWidth}px` : `calc((100% - ${periodWidth + spacing.detail * 3}px) / 3)` }
  }
  function compactFloatingAction() {
    return app && size.value.windowWidth <= spacing.floatingActionCompactMaxWidth
  }
  return { compactFloatingAction, appGridItem, appGridCell, appViewport, appLedgerCell, appWidthBelow }
}

export function appTextColor(active = false) {
  return app ? { color: active ? themePalette().accentColor : (isDark.value ? '#eeeeef' : '#27272a') } : {}
}

export function appButtonTextColor(primary = true) {
  return app ? { color: primary ? themePalette().onAccentColor : (isDark.value ? '#eeeeef' : '#334155') } : {}
}

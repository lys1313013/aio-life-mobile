import spacing from '../styles/spacing.json'

// iPad 窗口化后 SDK 5.39 的 windowWidth/Height 仍可能是整屏尺寸。
// UniPage 已按窗口完成布局。保留系统安全区，悬浮栏只在 Tab 页另行避让。
export function iosPageWindow() {
  const info = uni.getWindowInfo()
  const pages = getCurrentPages()
  const page = pages[pages.length - 1]
  if (!page || !(page.width > 0 && page.height > 0)) return info
  const windowed = page.width < info.windowWidth - spacing.hairline ||
    page.height < info.windowHeight - spacing.hairline
  // 窗口左上角的系统控制按钮占用首行，避免与返回、日期按钮重叠。
  const statusBarHeight = Math.max(info.statusBarHeight || 0, info.safeAreaInsets?.top || 0)
    + (windowed ? spacing.controlMin : 0)
  return { ...info, windowWidth: page.width, windowHeight: page.height, statusBarHeight }
}

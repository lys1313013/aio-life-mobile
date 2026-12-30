import spacing from '../styles/spacing.json'
import { iosTabSafeArea } from './ios-vertical-tabs.ts'

// SDK 5.39 在 iPad 浮窗中可能返回整屏尺寸，在 iPhone Duo 展开后可能仍返回外屏尺寸。
// UniPage 已按窗口完成布局。保留系统安全区，悬浮栏只在 Tab 页另行避让。
export function iosPageWindow() {
  const info = uni.getWindowInfo()
  const pages = getCurrentPages()
  const page = pages[pages.length - 1]
  if (!page || !(page.width > 0 && page.height > 0)) return info
  // 仅 iPad 浮窗左上角的系统控制按钮需要额外占用首行。
  const windowed = (page.width < info.windowWidth - spacing.hairline ||
    page.height < info.windowHeight - spacing.hairline) && uni.getDeviceInfo().deviceType === 'pad'
  const statusBarHeight = Math.max(info.statusBarHeight || 0, info.safeAreaInsets?.top || 0)
    + (windowed ? spacing.controlMin : 0)
  return { ...info, windowWidth: page.width, windowHeight: page.height, statusBarHeight,
    safeAreaInsets: iosTabSafeArea(page.route, info.safeAreaInsets) }
}

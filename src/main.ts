import { createSSRApp } from 'vue'
import App from './App.uvue'
// #ifdef WEB
import { mobileEntryUrl } from './services/web-entry.ts'
import { restoreSession, session } from './services/session.ts'

// 在 H5 路由首次读取 hash 前处理年报直达链接和浏览器随 302 保留的 Web 菜单地址。
const annualLink = window.location.hash.split('?')[0] === '#/pages/annual-report/index'
const entry = annualLink ? new URL(window.location.href) : mobileEntryUrl(window.location.href)
if (entry && entry.origin === window.location.origin) {
  // Web 与 H5 不共享登录态。未登录时直接进入登录页，避免业务页和容器重复跳转。
  restoreSession()
  if (!session.token) entry.hash = annualLink ? '/pages/login/index?from=annual-report' : '/pages/login/index'
  window.history.replaceState(window.history.state, '', entry.href)
} else if (entry) {
  window.location.replace(entry.href)
}
// #endif

export function createApp() {
  return { app: createSSRApp(App) }
}

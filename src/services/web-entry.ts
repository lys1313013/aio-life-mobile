import { nativeDestination } from './life-catalog.ts'

export function mobileEntryUrl(href: string) {
  const url = new URL(href)
  if (url.hostname !== 'mobile.aiolife.top' || !url.hash.startsWith('#/') ||
      url.hash === '#/' || url.hash.startsWith('#/pages/')) return null

  const route = url.hash.slice(1)
  const path = route.split('?')[0]
  const destination = path === '/auth/login' ? '/pages/home/index' : nativeDestination(path)
  if (!destination) {
    // 仅 Web 支持的功能留在桌面版，显式关闭本次入口的再次跳转。
    const web = new URL('https://aiolife.top/?desktop=1')
    url.searchParams.forEach((value, key) => {
      if (key.toLowerCase() !== 'desktop') web.searchParams.append(key, value)
    })
    web.hash = url.hash
    return web
  }

  const page = new URL(destination, url.origin)
  if (path !== '/auth/login') {
    new URLSearchParams(route.slice(path.length)).forEach((value, key) => {
      // kind、admin 等由菜单定义的页面模式优先。
      if (!page.searchParams.has(key)) page.searchParams.set(key, value)
    })
  }
  url.hash = page.pathname + page.search
  return url
}

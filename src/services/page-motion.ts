import { nextTick } from 'vue'
import tabs from './tab-bar.generated.json'

const tabRoutes = tabs.map(tab => '/' + tab.pagePath)
const sessionRoutes = ['/pages/login/index', '/pages/auth/index']
function routePath(url: string) {
  const path = (url || '').split('?')[0]
  return path === '/' ? '/pages/home/index' : path
}
export function isPageMotionRoute(url: string) {
  const path = routePath(url)
  return path.startsWith('/pages/') && !sessionRoutes.includes(path)
}
export function pageMotionDirection(to: string, from: string, currentPosition: number, previousPosition: number, method = '') {
  const target = routePath(to), current = routePath(from)
  if (target === current || !isPageMotionRoute(to) || !isPageMotionRoute(from)) return ''
  // 重置导航栈和底部 Tab 平级切换，不伪装成层级进退。
  if (['switchTab', 'redirectTo', 'reLaunch'].includes(method)) return ''
  if (tabRoutes.includes(target) && tabRoutes.includes(current)) return ''
  if (method === 'navigateBack' || currentPosition < previousPosition) return 'back'
  if (tabRoutes.includes(target)) return ''
  return 'forward'
}

let navigation: { method: string; target: string } | null = null
/** 在菜单锁放行后记录真实导航；App 交给原生窗口，微信保持宿主导航。 */
export function configurePageMotion(name: string, options: any = {}) {
  const pages = getCurrentPages()
  const current = '/' + (pages[pages.length - 1]?.route || '')
  const target = name === 'navigateBack'
    ? '/' + (pages[Math.max(0, pages.length - 1 - (options.delta || 1))]?.route || '')
    : options.url || ''
  // #ifdef WEB
  navigation = { method: name, target: routePath(target) }
  // #endif
  // #ifdef APP
  const direction = pageMotionDirection(target, current, 0, 0, name)
  if ((name === 'navigateTo' || name === 'navigateBack') && direction) {
    options.animationDuration ??= 360
    if (name === 'navigateTo') options.animationType ??= 'pop-in'
  }
  // #endif
}

// #ifdef WEB
let installed = false
// 懒加载页面的首个 tick 可能只有路由外壳。只量一次落点，不让可被表单替换的
// 加载节点参与浏览器快照，否则详情一到，浏览器会直接中止整个转场。
function waitForSharedTarget(): Promise<DOMRect | null> {
  const measure = () => document.querySelector('.page-motion-target')?.getBoundingClientRect()
  const rect = measure()
  if (rect?.width && rect.height) return Promise.resolve(rect)
  return new Promise(resolve => {
    const observer = new MutationObserver(() => {
      const target = measure()
      if (target?.width && target.height) finish(target)
    })
    const timeout = window.setTimeout(() => finish(null), 350)
    function finish(target: DOMRect | null) {
      window.clearTimeout(timeout)
      observer.disconnect()
      resolve(target)
    }
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
  })
}

function sharedPageAnimations(root: HTMLElement, name: string, from: DOMRect, to: DOMRect) {
  // 旧图保持原有像素尺寸，仅平移和等比缩放。两页文字错开淡出、淡入。
  const scale = Math.min(to.width / from.width, to.height / from.height)
  const x = to.left + (to.width - from.width * scale) / 2
  const y = to.top + (to.height - from.height * scale) / 2
  return [
    root.animate({ transform: [
      `translate(${from.left}px, ${from.top}px) scale(1)`,
      `translate(${x}px, ${y}px) scale(${scale})`,
    ] }, { pseudoElement: `::view-transition-group(${name})`, duration: 360, easing: 'cubic-bezier(.33, .12, .36, 1)', fill: 'both' }),
    root.animate({ opacity: [1, 0] },
      { pseudoElement: '::view-transition-old(root)', duration: 130, easing: 'ease-in-out', fill: 'both' }),
    root.animate({ opacity: [0, 1] },
      { pseudoElement: '::view-transition-new(root)', delay: 70, duration: 170, easing: 'ease-out', fill: 'both' }),
  ]
}

export function installPageMotion(router: any) {
  if (installed || !router?.beforeResolve) return
  installed = true
  let lastPosition = Number(window.history.state?.position || 0)
  let active: { release: () => void; skip: () => void } | null = null
  let revision = 0
  router.beforeResolve((to: any, from: any) => {
    const method = navigation?.target === routePath(to.fullPath) ? navigation.method : ''
    navigation = null
    const direction = pageMotionDirection(to.fullPath, from.fullPath,
      Number(window.history.state?.position || 0), lastPosition, method)
    active?.release()
    active?.skip()
    active = null
    if (!direction || typeof document.startViewTransition !== 'function'
      || document.visibilityState === 'hidden'
      || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const version = ++revision
    return new Promise<void>(allowNavigation => {
      let release = () => {}
      const updated = new Promise<void>(resolve => { release = resolve })
      const root = document.documentElement
      root.classList.add('aio-page-motion')
      root.classList.toggle('aio-page-motion-back', direction === 'back')
      root.classList.remove('aio-page-motion-shared')
      const source = direction === 'forward' ? document.querySelector('.page-motion-source') : null
      const name = source && getComputedStyle(source).viewTransitionName
      const origin = source && name && name !== 'none' ? source.getBoundingClientRect() : null
      let target: DOMRect | null = null
      let animations: Animation[] = []
      let transition: ViewTransition
      try {
        transition = document.startViewTransition(async () => {
          allowNavigation()
          await updated
          await nextTick()
          if (origin?.width && origin.height && active?.release === release) {
            target = await waitForSharedTarget()
            if (target && active?.release === release) root.classList.add('aio-page-motion-shared')
          }
        })
      } catch (_) {
        root.classList.remove('aio-page-motion', 'aio-page-motion-back', 'aio-page-motion-shared')
        allowNavigation()
        return
      }
      active = { release, skip: () => transition.skipTransition() }
      // 路由异常或页面在快照前隐藏时也必须放行，不能把导航锁在动画里。
      const timeout = window.setTimeout(() => { allowNavigation(); release(); transition.skipTransition() }, 1500)
      const finish = () => {
        window.clearTimeout(timeout)
        // 移除填充末帧的动画，避免下次进入相同快照时沿用上次的位置。
        animations.forEach(animation => animation.cancel())
        allowNavigation()
        release()
        if (version !== revision) return
        active = null
        root.classList.remove('aio-page-motion', 'aio-page-motion-back', 'aio-page-motion-shared')
      }
      transition.ready.then(async () => {
        if (active?.release !== release) return
        const back = direction === 'back'
        try {
          const options = { duration: 360, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }
          animations = name && origin && target ? sharedPageAnimations(root, name, origin, target) : [
            root.animate({ transform: back ? ['translateX(-25%)', 'translateX(0)'] : ['translateX(100%)', 'translateX(0)'] },
              { ...options, pseudoElement: '::view-transition-new(root)' }),
            root.animate({ transform: back ? ['translateX(0)', 'translateX(100%)'] : ['translateX(0)', 'translateX(-25%)'] },
              { ...options, pseudoElement: '::view-transition-old(root)' }),
          ]
          await Promise.all(animations.map(animation => animation.finished.catch(() => {})))
        } catch (_) { /* 动画不支持时仍保留已经完成的导航。 */ }
        transition.skipTransition()
      }, () => { allowNavigation(); release() })
      transition.finished.then(finish, finish)
    })
  })
  router.afterEach(async () => {
    lastPosition = Number(window.history.state?.position || 0)
    const pending = active
    await nextTick()
    pending?.release()
  })
  router.onError(() => { active?.release(); active?.skip() })
}
// #endif

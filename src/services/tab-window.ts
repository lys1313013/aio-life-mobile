import { inject, onBeforeUnmount, onMounted, provide, reactive, ref } from 'vue'
import { onHide, onReady, onResize, onShow, onUnload } from '@dcloudio/uni-app'
import { useRefreshTheme } from './refresh-theme.ts'
// #ifdef MP-WEIXIN || APP-ANDROID
import tabs from './tab-bar.generated.json'
import { beginTabTransition, leaveTabEntry } from './weixin-tab-bar.ts'
// #endif
// #ifdef MP-WEIXIN
import { createTabPreload } from './tab-preload.ts'
// #endif

type Handler = () => void
type ResizeHandler = (event: any) => void
type Panel = {
  show: Handler[]
  hide: Set<Handler>
  ready: Handler[]
  resize: ResizeHandler[]
  unload: Handler[]
}
type SwitchRequest = { path: string; complete: Handler; cancel: Handler }

// 原生页面负责前后台、返回和销毁。窗口内切换只通知离开和进入的两个面板。
export function createTabWindow(entry: string) {
  const current = ref(entry)
  const visited = reactive<Record<string, boolean>>({ [entry]: true })
  const panels = new Map<string, Panel>()
  let visible = false
  let ready = false
  let waiting: SwitchRequest | null = null
  const preload =
    // #ifdef MP-WEIXIN
    android ? createTabPreload(visited, () => visible && ready && !waiting && panels.has(current.value)) :
    // #endif
    null

  function schedulePreload() {
    if (current.value !== 'pages/home/index') preload?.start()
    else preload?.schedule()
  }

  function activate() {
    const request = waiting
    if (!request || !visible || !panels.has(request.path)) return
    waiting = null
    if (request.path !== current.value) {
      panels.get(current.value)?.hide.forEach(run => run())
      // 同一次渲染交换两个面板的可见性，首访等到新面板挂载再离开旧面板。
      current.value = request.path
    }
    panels.get(current.value)?.show.forEach(run => run())
    request.complete()
    schedulePreload()
  }
  function cancel(expected?: SwitchRequest) {
    if (expected && expected !== waiting) return
    const request = waiting
    waiting = null
    request?.cancel()
    if (request) preload?.schedule()
  }
  function select(request: SwitchRequest) {
    cancel()
    waiting = request
    visited[request.path] = true
    activate()
  }
  function attach(path: string, panel: Panel) {
    panels.set(path, panel)
    if (visible && current.value === path) panel.show.forEach(run => run())
    if (waiting?.path === path) activate()
    if (ready) panel.ready.forEach(run => run())
    preload?.attached(path)
  }
  function detach(path: string) {
    const panel = panels.get(path)
    if (!panel) return
    panels.delete(path)
    panel.unload.forEach(run => run())
  }
  function show() {
    if (visible) return
    visible = true
    panels.get(current.value)?.show.forEach(run => run())
    schedulePreload()
  }
  function hide() {
    if (!visible) return
    visible = false
    preload?.pause()
    cancel()
    panels.get(current.value)?.hide.forEach(run => run())
  }
  function unload() {
    hide()
    panels.forEach((_, path) => detach(path))
  }
  function pageReady() {
    ready = true
    panels.forEach(panel => panel.ready.forEach(run => run()))
    schedulePreload()
  }
  function resize(event: any) {
    panels.forEach(panel => panel.resize.forEach(run => run(event)))
  }
  return { current, visited, preload, select, cancel, attach, detach, show, hide, unload, pageReady, resize }
}

type TabWindow = ReturnType<typeof createTabWindow>
const windowKey = 'aio-tab-window'
const hideKey = 'aio-tab-hide'

// #ifdef MP-WEIXIN
let activeWindow: TabWindow | null = null
let installed = false
let android = false
let nativeTarget = ''
// #endif

// #ifdef MP-WEIXIN || APP-ANDROID
// 原生切页会更换窗口。只记住实际显示过的标签，不让预加载或被拦截的跳转改变起点。
let lastShown: { index: number } | null = null
function provideTabSlide(panel: Panel, pagePath: string, initial: boolean) {
  const item = { index: tabs.findIndex(tab => tab.pagePath === pagePath) }
  const offset = () => lastShown ? lastShown.index - item.index : 0
  // 原生首访在底栏初次绘制前就给出起点。同窗面板等到真正显示时再播放。
  const slide = ref(initial ? offset() : 0)
  provide('tabSlideOffset', slide)
  panel.show.push(() => {
    if (lastShown === item) return
    slide.value = offset()
    lastShown = item
  })
  panel.hide.add(() => { slide.value = 0 })
  panel.unload.push(() => {
    if (lastShown === item) lastShown = null
  })
}
// #endif

// #ifdef APP-ANDROID
export function installAndroidTabSwitch() {
  // 菜单校验通过后才开始等待目标页，切换和页面缓存仍由原生路由负责。
  uni.addInterceptor('switchTab', {
    invoke(options) {
      const tab = tabs.find(item => '/' + item.pagePath === options.url)
      if (tab) beginTabTransition(tab.pagePath)
    },
  })
}
// #endif

// #ifdef MP-WEIXIN
export function installWeixinTabSwitch() {
  if (installed) return
  installed = true
  android = uni.getDeviceInfo().platform === 'android'
  // 在 App 的菜单权限拦截器之后注册。未授权的导航会先被中止，解锁恢复时才到达这里。
  uni.addInterceptor('switchTab', {
    invoke(options) {
      const path = tabs.find(item => '/' + item.pagePath === options.url)?.pagePath
      if (!path) return
      const host = activeWindow
      if (!host) {
        // 从子页调用 switchTab 仍需微信关闭整个子页栈。
        if (android) nativeTarget = path
        beginTabTransition(path)
        return
      }
      const finish = (ok: boolean) => {
        const result = { errMsg: ok ? 'switchTab:ok' : 'switchTab:fail cancel' }
        if (ok) options.success?.(result)
        else options.fail?.(result)
        options.complete?.(result)
      }
      const request = { path, complete: () => finish(true), cancel: () => finish(false) }
      beginTabTransition(path, () => host.cancel(request))
      host.select(request)
      return false
    },
  })
}
// #endif

export function useTabEntry(entry: string) {
  const host = createTabWindow(entry)
  const refreshTheme = useRefreshTheme()
  provide(windowKey, { host, refreshTheme })
  onShow(() => {
    // #ifdef MP-WEIXIN
    if (android) {
      activeWindow = host
      if (nativeTarget === entry) host.current.value = entry
      nativeTarget = ''
    }
    // #endif
    host.show()
  })
  function leave() {
    // #ifdef MP-WEIXIN
    if (activeWindow === host) activeWindow = null
    // #endif
    // #ifdef MP-WEIXIN || APP-ANDROID
    leaveTabEntry(host.current.value)
    // #endif
    host.hide()
  }
  onHide(() => leave())
  onUnload(() => { leave(); host.unload() })
  onReady(() => host.pageReady())
  onResize(event => host.resize(event))
}

export function useTabWindow() {
  return inject<{ host: TabWindow; refreshTheme: ReturnType<typeof useRefreshTheme> }>(windowKey)!
}

export function useTabPanel(pagePath: string) {
  const { host, refreshTheme } = useTabWindow()
  const panel: Panel = { show: [], hide: new Set(), ready: [], resize: [], unload: [] }
  const initial = host.current.value === pagePath
  // #ifdef MP-WEIXIN || APP-ANDROID
  provideTabSlide(panel, pagePath, initial)
  // #endif
  provide(hideKey, panel.hide)
  onMounted(() => host.attach(pagePath, panel))
  onBeforeUnmount(() => host.detach(pagePath))
  return {
    pagePath,
    initial,
    preload: host.preload,
    refreshTheme,
    onShow(run: Handler) { panel.show.push(run) },
    onHide(run: Handler) { panel.hide.add(run) },
    onReady(run: Handler) { panel.ready.push(run) },
    onResize(run: ResizeHandler) { panel.resize.push(run) },
    onUnload(run: Handler) { panel.unload.push(run) },
  }
}

// 子组件的滑动手势和临时详情都随所属面板离开而取消。
export function onTabHide(run: Handler) {
  const handlers = inject<Set<Handler>>(hideKey)!
  handlers.add(run)
  onBeforeUnmount(() => { handlers.delete(run) })
}

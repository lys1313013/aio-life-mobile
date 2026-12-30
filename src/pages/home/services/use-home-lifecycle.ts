import { ref, nextTick } from 'vue'
// #ifdef WEB
import { onMounted, onBeforeUnmount } from 'vue'
// #endif
import { session } from '../../../services/session.ts'
import { createHomeRefreshScheduler } from './refresh-scheduler.ts'

interface HomeTabEvents {
  initial: boolean
  onShow(callback: () => void): void
  onHide(callback: () => void): void
  onUnload(callback: () => void): void
}
interface LifecycleHandlers {
  enter: () => void
  suspend: (closeEditors: boolean) => void
  unload: () => void
  rememberScroll: () => void
  restoreScroll: () => Promise<void>
  tick: () => void
  load: () => Promise<void>
  loaded: () => void
}

// 页面可见性、H5 前后台、时钟和整页请求共用生命周期，组件卸载后不再启动新任务。
export function useHomeLifecycle(tab: HomeTabEvents, handlers: LifecycleHandlers) {
  const scheduler = createHomeRefreshScheduler()
  const refreshing = ref(false)
  const loading = ref(false)
  let timer: ReturnType<typeof setInterval> | null = null
  let task: Promise<void> | null = null
  let generation = 0
  let pull = 0
  let shown = tab.initial
  let visible = true
  // #ifdef WEB
  visible = document.visibilityState !== 'hidden'
  // #endif
  let active = shown && visible
  let disposed = false

  function capture() {
    const token = session.token, version = generation
    return () => !!token && active && token === session.token && version === generation
  }

  function stopTimer() {
    if (timer != null) clearInterval(timer)
    timer = null
  }

  function startClock() {
    if (!active || timer != null) return
    handlers.tick()
    timer = setInterval(handlers.tick, 60000)
  }

  function reset() {
    generation++
    task = null
    pull++
    loading.value = false
    refreshing.value = false
    scheduler.clear()
    stopTimer()
  }

  function suspend(closeEditors: boolean) {
    generation++
    active = false
    task = null
    pull++
    stopTimer()
    scheduler.pause()
    refreshing.value = loading.value = false
    handlers.suspend(closeEditors)
  }

  function enter() {
    if (disposed || !visible || !shown) return
    active = true
    handlers.enter()
    if (active) void handlers.restoreScroll()
  }

  function refresh() {
    if (task) return task
    if (!active || !session.token) return Promise.resolve()
    generation++
    scheduler.pause()
    loading.value = true
    const operation = handlers.load().finally(() => {
      if (task !== operation) return
      task = null
      loading.value = false
      handlers.loaded()
      if (active) scheduler.resume()
    })
    task = operation
    return operation
  }

  async function pullRefresh() {
    if (!active || refreshing.value) return
    const current = capture()
    const version = ++pull
    refreshing.value = true
    try {
      await nextTick()
      if (task) await task
      if (current()) await refresh()
    } finally {
      if (version === pull) refreshing.value = false
    }
  }

  tab.onShow(() => { shown = true; enter() })
  tab.onHide(() => {
    handlers.rememberScroll()
    shown = false
    suspend(true)
  })
  tab.onUnload(() => {
    disposed = true
    shown = false
    suspend(true)
    scheduler.clear()
    handlers.unload()
  })

  // #ifdef WEB
  function visibilityChanged() {
    visible = document.visibilityState !== 'hidden'
    if (visible) enter()
    else if (active) suspend(false)
  }
  onMounted(() => document.addEventListener('visibilitychange', visibilityChanged))
  onBeforeUnmount(() => document.removeEventListener('visibilitychange', visibilityChanged))
  // #endif

  return {
    scheduler, refreshing, loading, capture, startClock, suspend, reset, refresh, pullRefresh,
    get active() { return active },
    get shown() { return shown },
    get pending() { return task !== null },
  }
}

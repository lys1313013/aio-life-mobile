import { computed, getCurrentInstance, nextTick, provide, ref } from 'vue'
import { weixinRequestCount } from '../../../services/api.ts'
import { beginHomeTiming } from '../../../services/weixin-home-timing.ts'
import { createHomeQueue, initialSectionCount } from './home-priority.ts'

type Layout = {
  columns: number
  sections: { key: string; height: number }[]
}
type Bounds = { top: number; bottom: number }

export function useWeixinHomeStartup(options: {
  layout: () => Layout
  available: () => number
  bottom: () => number
  blocked: () => boolean
  dependenciesPending: (visible: (key: string) => boolean) => boolean
  preload: () => void
}) {
  const instance = getCurrentInstance()
  const count = ref(0)
  const layout = computed(options.layout)
  let generation = 0, active = false, released = false
  let measuring = false, dirty = false, firstData = false, prepared = false
  let mark = (_stage: string) => {}
  let idleTimer: ReturnType<typeof setTimeout> | null = null
  let top = 0, height = 0, end = 0, scrollVersion = 0
  const bounds = new Map<string, Bounds>()

  function priority(key: string) {
    if (key === 'neighbour') return 3
    const box = bounds.get(key)
    // 首批按骨架容量挂载，首次测量前都视作可见。后续新增的行先用上次列表底部估算。
    if (!box) return !height || end < top + height || key.startsWith('overview.') && top === 0 ? 0 : 1
    if (box.bottom > top && box.top < top + height) return 0
    return box.bottom > top - height && box.top < top + height * 2 ? 1 : 2
  }
  const queue = createHomeQueue({
    priority,
    order: key => key.startsWith('overview.') ? -1 : layout.value.sections.findIndex(row => row.key === key),
    settled(key, usable) {
      if (key === 'neighbour') return
      if (usable && priority(key) === 0) dataReady()
      measure()
    },
    idle: scheduleIdle,
  })
  provide('home-activation', queue.enqueue)

  function dataReady() {
    if (firstData || !active) return
    firstData = true
    mark('firstData')
    const version = generation
    void nextTick(() => {
      if (active && version === generation) { mark('interactive'); release() }
    })
  }
  function release() {
    if (released) return
    released = true
    options.preload()
    fill()
    scheduleIdle()
  }
  function checkVisible() {
    if (queue.visiblePending() || options.dependenciesPending(key => priority(key) === 0)) return
    mark('visibleSettled')
    // 所有卡片都为空、隐藏或失败时也要继续补位，不把这些结果计作首张数据。
    if (!firstData) release()
  }
  function expand(amount: number) {
    if (!active || options.blocked() || amount <= 0) return
    const { columns, sections } = layout.value
    const remaining = sections.slice(count.value).map(row => row.height)
    const more = initialSectionCount(amount, columns, remaining)
    if (more) { count.value += more; measure() }
  }
  function fill() {
    if (height && !measuring && count.value < layout.value.sections.length)
      expand(top + height * (released || top > 0 ? 2 : 1) - end)
  }
  function scheduleIdle() {
    if (!active || !released || measuring || idleTimer !== null || queue.busy()
      || options.blocked() || count.value >= layout.value.sections.length) return
    // 仅在当前批次完成、没有滚动或拖动时追加一行，避免连续同步挂载整页。
    idleTimer = setTimeout(() => {
      idleTimer = null
      if (active && !measuring && !queue.busy()) expand(1)
    }, 100)
  }
  function cancelIdle() {
    if (idleTimer !== null) clearTimeout(idleTimer)
    idleTimer = null
  }
  function measure() {
    if (!active) return
    if (measuring) { dirty = true; return }
    measuring = true
    const version = generation
    void nextTick(() => {
      if (!active || generation !== version) return
      dirty = false
      const atScroll = scrollVersion
      const query = uni.createSelectorQuery().in(instance?.proxy)
      query.select('.dashboard-scroll').boundingClientRect()
      query.select('.dashboard-content').boundingClientRect()
      query.selectAll('.dashboard-content >>> .home-sort-cell').boundingClientRect()
      query.exec(result => {
        if (!active || version !== generation) return
        measuring = false
        const viewport = result?.[0], content = result?.[1]
        if (viewport?.height && content) {
          const inset = options.bottom()
          height = Math.max(0, viewport.height - inset)
          if (atScroll === scrollVersion) top = Math.max(0, viewport.top - content.top)
          bounds.clear()
          end = 0
          for (const rect of result[2] || []) {
            if (!rect.height || !rect.id?.startsWith('home-order-')) continue
            const bottom = rect.bottom - content.top
            bounds.set(rect.id.slice('home-order-'.length), { top: rect.top - content.top, bottom })
            end = Math.max(end, bottom)
          }
          // 首次视图回执可能早于跨组件节点，容器高度依然可用于补位。
          if (!bounds.size) end = content.height - inset
        }
        mark('layout')
        if (dirty) { measure(); return }
        fill()
        if (!measuring) checkVisible()
        queue.kick()
        scheduleIdle()
      })
    })
  }
  function stop(clear = false) {
    generation++
    active = measuring = dirty = released = firstData = prepared = false
    cancelIdle()
    queue.stop()
    if (clear) { count.value = 0; bounds.clear(); height = top = end = 0 }
  }
  function enter() {
    stop()
    mark = beginHomeTiming(weixinRequestCount)
    mark('show')
  }
  function prepare() {
    if (prepared || count.value) return
    prepared = true
    const { columns, sections } = layout.value
    count.value = initialSectionCount(options.available(), columns, sections.map(row => row.height))
    const version = generation
    void nextTick(() => { if (version === generation) mark('shell') })
  }
  function start() {
    active = true
    queue.start()
    mark('dependencies')
    prepare()
    measure()
  }
  function scroll(offset: number) {
    if (!active) return
    scrollVersion++
    cancelIdle()
    top = offset
    if (count.value >= layout.value.sections.length && !queue.busy()) return
    fill()
    queue.kick()
    scheduleIdle()
  }
  return { count, enter, prepare, start, stop, scroll, measure, dataReady, enqueue: queue.enqueue, runNow: queue.runNow,
    running: () => active, released: () => released, priority, mark: (stage: string) => mark(stage) }
}

import { computed, getCurrentInstance, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useWindowResize } from '../../../services/window-resize.ts'
import spacing from '../../../styles/spacing.json'
import { calendarDrag } from './calendar-swipe.ts'
// #ifdef WEB
import { bindHorizontalWheel } from '../../../services/pager-mouse-drag.ts'
// #endif

const tabStride = spacing.controlMin + spacing.micro

/** 同步日历与顶部滑块。只有松手确认或点按才会切换查询范围。 */
export function useCalendarPager(options: {
  count: number
  current: () => number
  enabled: () => boolean
  loading: () => boolean
  select: (index: number) => void
}) {
  const instance = getCurrentInstance()
  const skipCardSort = inject<(() => void) | null>('home-card-action-touch', null)
  const viewport = ref<any>(null)
  const width = ref(0), stride = computed(() => width.value + spacing.section)
  const phase = ref('idle'), position = ref<number | null>(null)
  const progress = computed(() => position.value ?? options.current())
  const highlight = computed(() => Math.round(progress.value))
  const visited = ref<number[]>([])
  const pages = computed(() => phase.value === 'idle' ? [highlight.value] : visited.value)
  const duration = ref(280)
  const trackStyle = computed(() => ({
    transform: 'translateX(' + (pages.value[0] - progress.value) * stride.value + 'px)',
    transition: phase.value === 'settling' ? 'transform ' + duration.value + 'ms cubic-bezier(.3333,1,.6667,1)' : 'none',
  }))
  const indicatorStyle = computed(() => ({
    transform: 'translateX(' + Math.max(-.05, Math.min(options.count - 1 + .05, progress.value)) * tabStride + 'px)',
    transition: phase.value === 'dragging' ? 'none' : 'transform ' + duration.value + 'ms cubic-bezier(.22,.8,.26,1.12)',
  }))
  let gesture: ReturnType<typeof calendarDrag> | null = null
  let origin = 0, ignoreUntil = 0, disposed = false
  let releasedAt = 0, travel = 0, carry = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  function reveal(next: number) {
    // 首次横移只铺开手指带出的页面，原页留在原处，取消时保留年列表滚动位置。
    if (phase.value === 'idle') visited.value = [origin]
    const first = Math.max(0, Math.min(origin, Math.floor(next)))
    const last = Math.min(options.count - 1, Math.max(origin, Math.ceil(next)))
    for (let i = first; i <= last; i++) {
      if (!visited.value.includes(i)) visited.value.push(i)
    }
  }
  function finish() {
    if (phase.value !== 'settling') return
    clearTimeout(timer)
    phase.value = 'idle'
    // 慢响应期间留在已经滑入的页面，避免先闪回旧日历再跳到新日历。
    if (!options.loading()) position.value = null
  }
  function settle(index: number) {
    reveal(index)
    releasedAt = Date.now()
    travel = progress.value - index
    const remaining = Math.abs(travel)
    duration.value = Math.round(175 + 135 * Math.min(1, remaining))
    phase.value = 'settling'
    position.value = index
    clearTimeout(timer)
    if (index !== origin) options.select(index)
    if (remaining * stride.value < spacing.hairline) { finish(); return }
    // #ifdef WEB
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { finish(); return }
    // #endif
    // 部分原生端不派发 transitionend。
    timer = setTimeout(finish, duration.value + 32)
  }
  function releaseMouse() {
    // #ifdef WEB
    window.removeEventListener('mousemove', move)
    window.removeEventListener('mouseup', end)
    window.removeEventListener('blur', cancel)
    // #endif
  }
  function stopGesture() {
    if (gesture?.moved()) ignoreUntil = Date.now() + 400
    gesture = null
    releaseMouse()
  }
  function reset() {
    stopGesture()
    clearTimeout(timer)
    phase.value = 'idle'
    position.value = null
  }
  function cancel() {
    stopGesture()
    if (phase.value === 'dragging') settle(origin)
  }
  function start(event, tab = -1) {
    if (event.touches && event.touches.length !== 1) { cancel(); return }
    if (!options.enabled() || (event.button != null && event.button !== 0)) return
    if (!width.value) { void measure(); return }
    const point = event.touches?.[0] || event
    if (point.clientX == null) return
    if (event.touches) skipCardSort?.()
    // #ifdef WEB
    if (!event.touches) {
      if (event.sourceCapabilities?.firesTouchEvents) return
      event.preventDefault()
      window.addEventListener('mousemove', move)
      window.addEventListener('mouseup', end)
      window.addEventListener('blur', cancel)
    }
    // #endif
    ignoreUntil = 0
    origin = highlight.value
    carry = 0
    gesture = calendarDrag(point, origin, options.count - 1, tab < 0 ? stride.value : tabStride, tab)
  }
  function move(event) {
    if (!gesture) return
    if (!options.enabled() || (event.touches && event.touches.length !== 1)) { cancel(); return }
    let next = gesture.move(event.touches?.[0] || event)
    if (next == null) return
    event.preventDefault?.()
    clearTimeout(timer)
    // 吸附中再次横拖，从 easeOutCubic 当前帧接手，避免跳到终点再跟手。
    if (phase.value === 'settling') {
      carry = travel * Math.pow(Math.max(0, 1 - (Date.now() - releasedAt) / duration.value), 3)
    }
    next += carry * Math.max(0, 1 - Math.abs(next - origin))
    reveal(next)
    phase.value = 'dragging'
    position.value = next
  }
  function end(event) {
    if (!gesture) return
    if (!options.enabled() || (event.touches && (event.touches.length || event.changedTouches?.length !== 1))) { cancel(); return }
    const index = gesture.release(event.changedTouches?.[0] || event)
    stopGesture()
    if (phase.value === 'dragging') settle(index)
  }
  function ignoreClick() { return phase.value === 'dragging' || Date.now() < ignoreUntil }
  function tap(index: number) {
    if (ignoreClick() || !options.enabled()) return
    reset()
    options.select(index)
  }
  async function measure() {
    await nextTick()
    if (disposed || !options.enabled()) return
    uni.createSelectorQuery().in(instance?.proxy).select('.calendar-chart').boundingClientRect(rect => {
      if (!disposed && rect && !Array.isArray(rect) && rect.width > 0) width.value = rect.width
    }).exec()
  }
  watch(options.loading, loading => {
    if (!loading && phase.value === 'idle') position.value = null
  })
  watch(options.enabled, enabled => { reset(); if (enabled) void measure() })
  onMounted(measure)
  useWindowResize(() => { reset(); void measure() })
  // #ifdef WEB
  watch(viewport, (root, _, cleanup) => {
    const element = root?.$el || root
    if (!element) return
    cleanup(bindHorizontalWheel(element, step => {
      origin = highlight.value
      const target = origin + step
      if (target >= 0 && target < options.count) settle(target)
    }, () => options.enabled() && !gesture))
  }, { flush: 'post' })
  // #endif
  onUnmounted(() => { disposed = true; reset() })
  return { viewport, phase, pages, stride, highlight, trackStyle, indicatorStyle, start, move, end, cancel, finish, reset, tap, ignoreClick }
}

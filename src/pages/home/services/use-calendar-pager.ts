import { computed, getCurrentInstance, inject, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useWindowResize } from '../../../services/window-resize.ts'
import spacing from '../../../styles/spacing.json'
import { calendarDrag } from './calendar-swipe.ts'
import { calendarPeriods, calendarScope, calendarTitle } from './finance-calendar.ts'
import type { CalendarScope } from './finance-calendar.ts'
// #ifdef WEB
import { bindHorizontalWheel } from '../../../services/pager-mouse-drag.ts'
// #endif

const tabStride = spacing.controlMin + spacing.micro
type Pane = { offset: number; scope: CalendarScope }

/** 顶部拖选粒度，数据区翻时间。两者共用手势和轨道，只有确认翻页才发起查询。 */
export function useCalendarPager(options: {
  current: () => CalendarScope
  tabs: () => CalendarScope[]
  enabled: () => boolean
  loading: () => boolean
  select: (scope: CalendarScope, byDate: boolean) => void
}) {
  const instance = getCurrentInstance()
  const skipCardSort = inject<(() => void) | null>('home-card-action-touch', null)
  const viewport = ref<any>(null)
  const width = ref(0), stride = computed(() => width.value + spacing.section)
  const phase = ref('idle'), position = ref(0), tabOrigin = ref(-1)
  const pending = shallowRef<CalendarScope | null>(null)
  // 松手后若响应尚未到达，停在已滑入的范围。失败时恢复最后成功的日期和金额。
  const shown = computed(() => options.loading() && pending.value ? pending.value : options.current())
  const tabs = computed(options.tabs)
  const current = computed(() => tabs.value.findIndex(item => item.granularity === shown.value.granularity))
  const periods = computed(() => calendarPeriods(shown.value))
  const periodIndex = computed(() => periods.value.findIndex(item => item.key === shown.value.key))
  const canPrevious = computed(() => periodIndex.value > 0)
  const canNext = computed(() => periodIndex.value + 1 < periods.value.length)
  const progress = computed(() => tabOrigin.value < 0 ? current.value : tabOrigin.value + position.value)
  const highlight = computed(() => Math.round(progress.value))
  const visited = shallowRef<Pane[]>([])
  const pages = computed(() => phase.value === 'idle' ? [{ scope: shown.value, offset: 0 }] : visited.value)
  const duration = ref(280)
  const transition = computed(() => phase.value === 'settling' ? 'transform ' + duration.value + 'ms cubic-bezier(.3333,1,.6667,1)' : 'none')
  const trackStyle = computed(() => ({
    transform: 'translateX(' + -position.value * stride.value + 'px)',
    transition: transition.value,
  }))
  // 年月只短距离跟手，避免两个半截日期拼在一起。切换粒度时日期不参与横移。
  const datePosition = computed(() => tabOrigin.value < 0 ? position.value : 0)
  // 拖过半页后预览对应范围的年月和合计，查询及明细仍等松手确认。
  const heading = computed(() => {
    if (phase.value !== 'dragging' || tabOrigin.value >= 0) return shown.value
    return visited.value.find(pane => pane.offset === Math.round(position.value))?.scope ?? shown.value
  })
  const dateStyle = computed(() => ({
    transform: 'translateX(' + -datePosition.value * spacing.card + 'px)',
    transition: transition.value,
  }))
  const dates = computed(() => {
    const panes = tabOrigin.value < 0 ? pages.value : [{ scope: shown.value, offset: 0 }]
    // easeOutCubic 在总时长约 21% 处经过半程，此时交接两段文字。
    const fade = Math.round(duration.value * .21)
    const labels = panes.map(({ scope, offset }) => {
      const distance = Math.abs(offset - datePosition.value)
      const opacity = Math.max(0, Math.min(1, (0.5 - distance) * 4))
      const timing = distance ? fade + 'ms ease-out' : (duration.value - fade) + 'ms ease-out ' + fade + 'ms'
      const style = { left: offset * spacing.card + 'px', opacity, transition: phase.value === 'settling' ? 'opacity ' + timing : 'none' }
      return { label: calendarTitle(scope.date), active: scope.key === heading.value.key, style }
    })
    // 预留透明文字层，点箭头时新日期也能从透明开始过渡。
    labels.push({ label: '', active: false, style: { left: '0px', opacity: 0, transition: 'none' } })
    return labels
  })
  const indicatorStyle = computed(() => ({
    transform: 'translateX(' + Math.max(-.05, Math.min(tabs.value.length - 1 + .05, progress.value)) * tabStride + 'px)',
    transition: phase.value === 'dragging' ? 'none' : 'transform ' + duration.value + 'ms cubic-bezier(.22,.8,.26,1.12)',
  }))
  let gesture: ReturnType<typeof calendarDrag> | null = null
  let choices: CalendarScope[] = [], origin = 0, byDate = false
  let ignoreUntil = 0, disposed = false
  let releasedAt = 0, travel = 0, carry = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  function begin(scope: CalendarScope, tab = -1) {
    clearTimeout(timer)
    tabOrigin.value = tab
    visited.value = [{ offset: 0, scope }]
    position.value = 0
  }
  function reveal(offset: number, scope: CalendarScope) {
    if (visited.value.some(pane => pane.offset === offset && pane.scope.key === scope.key)) return
    // 快速反向点击或直接选择远期日期时，同一范围只挂载一次。
    visited.value = [...visited.value.filter(pane => pane.offset !== offset && pane.scope.key !== scope.key), { offset, scope }]
  }
  function clearMotion() {
    clearTimeout(timer)
    phase.value = 'idle'
    position.value = 0
    tabOrigin.value = -1
    visited.value = []
  }
  function finish() {
    if (phase.value === 'settling') clearMotion()
  }
  function settle(offset: number, target?: CalendarScope) {
    if (target) reveal(offset, target)
    releasedAt = Date.now()
    travel = position.value - offset
    const remaining = Math.abs(travel)
    duration.value = Math.round(175 + 135 * Math.min(1, remaining))
    phase.value = 'settling'
    position.value = offset
    clearTimeout(timer)
    if (target) {
      pending.value = target
      options.select(target, tabOrigin.value < 0)
    }
    if (!width.value || remaining * stride.value < spacing.hairline) { finish(); return }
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
    clearMotion()
    pending.value = null
  }
  function cancel() {
    stopGesture()
    if (phase.value === 'dragging') settle(0)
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
    byDate = tab < 0
    choices = byDate ? periods.value : tabs.value
    origin = byDate ? periodIndex.value : current.value
    carry = 0
    gesture = calendarDrag(point, origin, choices.length - 1, byDate ? stride.value : tabStride, tab)
  }
  function move(event) {
    if (!gesture) return
    if (!options.enabled() || (event.touches && event.touches.length !== 1)) { cancel(); return }
    let next = gesture.move(event.touches?.[0] || event)
    // 年视图只记录是否拖动以拦截误点，滚动仍交给年份列表。
    if (next == null || (byDate && choices.length === 1)) return
    event.preventDefault?.()
    if (phase.value !== 'dragging') {
      // 吸附中再次横拖，从 easeOutCubic 当前帧接手，避免跳到终点再跟手。
      if (phase.value === 'settling' && byDate === (tabOrigin.value < 0)) {
        carry = travel * Math.pow(Math.max(0, 1 - (Date.now() - releasedAt) / duration.value), 3)
      }
      begin(shown.value, byDate ? -1 : origin)
      phase.value = 'dragging'
    }
    next += carry * Math.max(0, 1 - Math.abs(next - origin))
    const first = Math.max(0, Math.min(origin, Math.floor(next)))
    const last = Math.min(choices.length - 1, Math.max(origin, Math.ceil(next)))
    for (let i = first; i <= last; i++) {
      if (i !== origin) reveal(i - origin, choices[i])
    }
    position.value = next - origin
  }
  function end(event) {
    if (!gesture) return
    if (!options.enabled() || (event.touches && (event.touches.length || event.changedTouches?.length !== 1))) { cancel(); return }
    const index = gesture.release(event.changedTouches?.[0] || event)
    stopGesture()
    if (phase.value === 'dragging') settle(index - origin, index === origin ? undefined : choices[index])
  }
  function ignoreClick() { return phase.value === 'dragging' || Date.now() < ignoreUntil }
  function tap(index: number) {
    if (ignoreClick() || !options.enabled()) return
    if (options.loading() && pending.value?.key === tabs.value[index].key) return
    reset()
    options.select(tabs.value[index], false)
  }
  function pickDate(date: string) {
    const from = shown.value
    if (!options.enabled() || !from.date || !date || date === from.date) return
    stopGesture()
    if (phase.value !== 'settling' || tabOrigin.value >= 0) begin(from)
    settle(position.value + (date < from.date ? -1 : 1), calendarScope(from.kind, from.granularity, date))
  }
  function turn(step: number) {
    const target = periods.value[periodIndex.value + step]
    if (target?.date) pickDate(target.date)
  }
  async function measure() {
    await nextTick()
    if (disposed || !options.enabled()) return
    uni.createSelectorQuery().in(instance?.proxy).select('.calendar-chart').boundingClientRect(rect => {
      if (!disposed && rect && !Array.isArray(rect) && rect.width > 0) width.value = rect.width
    }).exec()
  }
  watch(options.loading, loading => {
    if (loading || !pending.value) return
    if (pending.value.key !== options.current().key) reset()
    pending.value = null
  })
  watch(options.enabled, enabled => { reset(); if (enabled) void measure() })
  onMounted(measure)
  useWindowResize(() => { stopGesture(); clearMotion(); void measure() })
  // #ifdef WEB
  watch(viewport, (root, _, cleanup) => {
    const element = root?.$el || root
    if (!element) return
    cleanup(bindHorizontalWheel(element, turn, () => options.enabled() && !gesture && !!shown.value.date))
  }, { flush: 'post' })
  // #endif
  onUnmounted(() => { disposed = true; reset() })
  return { viewport, phase, pages, stride, shown, heading, current, highlight, trackStyle, dateStyle, dates, indicatorStyle,
    canPrevious, canNext, turn, pickDate, start, move, end, cancel, finish, reset, tap, ignoreClick }
}

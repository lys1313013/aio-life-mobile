import { computed, getCurrentInstance, nextTick, onMounted, onUnmounted, reactive, ref, type Ref } from 'vue'
import { onReady } from '@dcloudio/uni-app'
import spacing from '../styles/spacing.json'
import { createPeriodSwipe } from './period-swipe.ts'
import { useWindowResize } from './window-resize.ts'

const duration = 360
const easing = 'cubic-bezier(0.215, 0.61, 0.355, 1)'

/** 时迹和运动日历共用翻页轨道。相邻页与落点使用同一跨度，落位后再提交日期。 */
export function usePeriodPager(options: {
  root: Ref<any>
  viewport: string
  mouseScrollSelector?: string
  enabled: () => boolean
  canChange: (step: number) => boolean
  change: (step: number) => void
}) {
  const instance = getCurrentInstance()
  const width = ref(0), offset = ref(0), phase = ref('idle'), previews = ref(false)
  const stride = computed(() => width.value + spacing.section)
  let targetStep = 0, timer: ReturnType<typeof setTimeout> | undefined, disposed = false
  const surfaceStyle = computed(() => ({
    // 静止时移除 transform，日期详情弹窗仍以视口定位并覆盖底栏。
    transform: phase.value === 'idle' ? 'none' : `translateX(${offset.value}px)`,
    transition: transition('transform'),
  }))
  function transition(property: string) {
    return phase.value === 'settling' ? `${property} ${duration}ms ${easing}` : 'none'
  }
  const swipe = createPeriodSwipe({
    enabled: () => options.enabled() && width.value > 0 && phase.value !== 'settling' && phase.value !== 'committing',
    width: () => width.value,
    canChange: options.canChange,
    drag: value => { phase.value = 'dragging'; offset.value = value },
    settle,
  })
  function settle(step: number) {
    targetStep = step
    phase.value = 'settling'
    offset.value = -step * stride.value
    // 原生端及减少动画模式不一定发送 transitionend。
    timer = setTimeout(finish, duration)
  }
  function turn(step: number) {
    if (phase.value !== 'idle' || !options.enabled() || !options.canChange(step)) return
    if (!width.value) { options.change(step); return }
    swipe.cancel()
    previews.value = true
    settle(step)
  }
  function finish() {
    if (phase.value !== 'settling') return
    phase.value = 'committing'
    if (targetStep) options.change(targetStep)
    // 日期更新与轨道归零必须在同一轮渲染完成，不能先把新日期画在旧偏移处。
    if (!disposed) reset()
  }
  function reset() {
    if (timer) clearTimeout(timer)
    swipe.cancel()
    targetStep = 0
    offset.value = 0
    phase.value = 'idle'
    previews.value = false
  }
  function start(event: Parameters<typeof swipe.touchStart>[0]) {
    if (phase.value !== 'idle' || !options.enabled()) return
    previews.value = options.canChange(-1) || options.canChange(1)
    swipe.touchStart(event)
  }
  function end(event: Parameters<typeof swipe.touchEnd>[0]) { swipe.touchEnd(event); if (phase.value === 'idle') previews.value = false }
  function cancel() { swipe.touchCancel(); if (phase.value === 'idle') previews.value = false }
  function ignoreClick() { return phase.value !== 'idle' || swipe.ignoreClick() }
  async function measure() {
    await nextTick()
    if (disposed) return
    uni.createSelectorQuery().in(instance?.proxy).select(options.viewport).boundingClientRect(rect => {
      if (!disposed && rect && !Array.isArray(rect)) width.value = rect.width
    }).exec()
  }
  useWindowResize(() => { reset(); measure() })
  onMounted(measure)
  onReady(measure)
// #ifdef WEB
  let release: (() => void) | undefined
  onMounted(() => {
    const element = options.root.value?.$el || options.root.value
    if (!element) return
    let tracking = false
    let scroll: HTMLElement | null = null, initialLeft = 0
    const eventOf = (event: MouseEvent, ended = false) => ({ touches: ended ? [] : [event], changedTouches: [event], preventDefault: () => event.preventDefault() })
    const down = (event: MouseEvent) => {
      if (event.button !== 0 || (event.target as HTMLElement).closest('input, textarea, [role="dialog"]')) return
      tracking = true
      scroll = options.mouseScrollSelector ? element.querySelector(options.mouseScrollSelector) : null
      initialLeft = scroll?.scrollLeft || 0
      event.preventDefault()
      start(eventOf(event))
    }
    const move = (event: MouseEvent) => {
      if (!tracking) return
      const dx = swipe.touchMove(eventOf(event))
      if (scroll && dx !== undefined) scroll.scrollLeft = initialLeft - dx
    }
    const up = (event: MouseEvent) => { if (tracking) { tracking = false; scroll = null; end(eventOf(event, true)) } }
    const blur = () => { tracking = false; scroll = null; cancel() }
    const click = (event: MouseEvent) => {
      if (event.detail !== 0 && ignoreClick()) { event.preventDefault(); event.stopImmediatePropagation() }
    }
    element.addEventListener('mousedown', down)
    element.addEventListener('click', click, true)
    document.addEventListener('mousemove', move)
    document.addEventListener('mouseup', up)
    window.addEventListener('blur', blur)
    release = () => {
      element.removeEventListener('mousedown', down)
      element.removeEventListener('click', click, true)
      document.removeEventListener('mousemove', move)
      document.removeEventListener('mouseup', up)
      window.removeEventListener('blur', blur)
    }
  })
// #endif
  onUnmounted(() => {
    disposed = true
    reset()
    // #ifdef WEB
    release?.()
    // #endif
  })
  // 位移每帧变化。只有轨道组件读取样式，日历和时间轴只响应翻页阶段变化。
  const surface = reactive({ style: surfaceStyle })
  return { phase, previews, stride, offset, surface, transition, start, move: swipe.touchMove, end, cancel,
    turn, finish, reset, measure, ignoreClick }
}

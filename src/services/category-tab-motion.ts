import { nextTick, onUnmounted, ref } from 'vue'
import spacing from '../styles/spacing.json'

// 两个滚动区直接驱动 scroll-top，目录高亮单独移动。改目标时保留位置和速度。
export function useTabScrollMotion(initial = 0, highlight = false) {
  const offset = ref(initial)
  const moving = ref(false)
  let revision = 0
  let target = initial
  // 小程序和 App 使用 scroll-view 自带的平滑滚动，避免每帧跨端传递坐标。
  let native = true
  // #ifdef WEB
  native = false
  let frame = 0, lastTime = 0
  let position = initial, velocity = 0, reach = 0, damping = 0
  let maxStep = Infinity
  const frequency = highlight ? 23 : 21

  function retarget(to: number) {
    target = to
    const distance = Math.abs(target - position)
    // 远距离限制弹簧拉力，中段匀速滑行。接近目标后逐渐减速，只有高亮有可见回弹。
    reach = Math.max(highlight ? spacing.controlMin * 2 : spacing.controlMin * 12, distance / 7)
    damping = highlight ? 0.67 + 0.12 * Math.min(1, distance / (7 * spacing.controlMin)) : 0.91
  }
  function tick(time: number) {
    // 按时间积分，限制掉帧后一次推进的距离，并让 60Hz 和 120Hz 的手感一致。
    const elapsed = Math.max(0, Math.min((time - lastTime) / 1000, 1 / 30))
    lastTime = time
    const steps = Math.max(1, Math.ceil(elapsed * 240))
    const dt = elapsed / steps
    const speedLimit = maxStep / elapsed
    for (let i = 0; i < steps; i++) {
      const delta = target - position
      const stretch = Math.max(-reach, Math.min(reach, delta))
      velocity += (frequency * frequency * stretch - 2 * damping * frequency * velocity) * dt
      velocity = Math.min(speedLimit, Math.max(-speedLimit, velocity))
      position += velocity * dt
      if (!highlight && delta * (target - position) <= 0) {
        position = target
        velocity = 0
        break
      }
    }
    if (Math.abs(target - position) < 0.12 && Math.abs(velocity) < 5) {
      offset.value = target
      moving.value = false
      frame = 0
      return
    }
    offset.value = highlight ? position : Math.round(position)
    frame = requestAnimationFrame(tick)
  }
  // #endif

  function stop(at?: number) {
    revision++
    // #ifdef WEB
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    // #endif
    // 原生 scroll-view 已收到终点，手指接管时同时撤回该目标，停在最近的实际位置。
    if (native && moving.value && at != null) {
      target = at
      offset.value = at
    }
    moving.value = false
  }
  async function move(from: number, to: number, animate = true, viewportHeight = 0) {
    // #ifdef WEB
    // 短屏和低帧率也要看见途经的内容，相邻两帧至少有半屏重合。
    maxStep = viewportHeight > 0 ? Math.max(1, Math.floor(viewportHeight * .45)) : Infinity
    const spring = animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (spring && moving.value) {
      retarget(to)
      return
    }
    // #endif
    stop()
    target = to
    // 用户手动滚动后先同步实际位置，重复点同一个分类也能回到组首。
    if (!highlight) {
      const version = revision
      offset.value = from
      // 微信同批更新时可能先应用 scroll-top，导致跳切。先在当前位置开启动画，
      // 等视图提交后再写目标，首次打开时也让末组先按可用高度排版。
      if (native) moving.value = animate && from !== to
      await nextTick()
      if (version !== revision) return
    }
    // #ifdef WEB
    if (spring && Math.abs(to - from) >= spacing.hairline) {
      position = from
      velocity = 0
      retarget(to)
      moving.value = true
      lastTime = performance.now()
      frame = requestAnimationFrame(tick)
      return
    }
    // #endif
    offset.value = to
  }
  // 原生滚动途中仍要记住目的地，快速反向时不能用中间位置判断目标是否可见。
  function observe(top: number) {
    // 目标尚未下发时，忽略上一次滚动迟到的到达通知。
    if (native && offset.value === target && Math.abs(top - target) <= spacing.hairline) moving.value = false
  }
  onUnmounted(stop)
  return { offset, moving, native, move, stop, observe, destination: () => target }
}

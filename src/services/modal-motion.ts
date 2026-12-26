import spacing from '../styles/spacing.json'

export interface ModalAnchor {
  left: number
  top: number
  width: number
  height: number
}

// #ifdef WEB
type ModalElement = HTMLElement & { __modalMotion?: Animation[]; __modalTrigger?: HTMLElement }
function surface(element: HTMLElement) { return element.classList.contains('modal-mask') ? element : element.querySelector<HTMLElement>('.modal-mask') || element }
export function enterModal(element: ModalElement, done: () => void, enabled: boolean) {
  element.inert = false
  element.removeAttribute('aria-hidden')
  surface(element).removeAttribute('data-modal-leaving')
  const trigger = document.activeElement
  if (trigger instanceof HTMLElement && trigger !== document.body) element.__modalTrigger = trigger
  runModalMotion(element, done, enabled, false)
}
export function leaveModal(element: ModalElement, done: () => void, enabled: boolean) {
  surface(element).setAttribute('data-modal-leaving', 'true')
  element.setAttribute('aria-hidden', 'true')
  element.inert = true
  runModalMotion(element, () => {
    const trigger = element.__modalTrigger
    done()
    if (trigger?.isConnected && (!document.activeElement || document.activeElement === document.body || element.contains(document.activeElement))) trigger.focus({ preventScroll: true })
  }, enabled, true)
}
function runModalMotion(element: ModalElement, done: () => void, enabled: boolean, leaving: boolean) {
  const mask = surface(element)
  const motion = mask.getAttribute('data-modal-motion')
  const backdrop = mask.querySelector<HTMLElement>('.modal-backdrop')
  const panel = mask.querySelector<HTMLElement>('.modal-panel')
  // 下拖、回弹或进场中关闭都从当前帧收回。
  const sliding = motion === 'slide'
  const interrupted = sliding && leaving
  const start = interrupted && panel ? getComputedStyle(panel).transform : 'translateY(0)'
  const alpha = interrupted && backdrop ? Number(getComputedStyle(backdrop).opacity) : 1
  element.__modalMotion?.forEach(animation => animation.cancel())
  element.__modalMotion = undefined
  if (!enabled || motion === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { done(); return }
  if (!backdrop || !panel || typeof element.animate !== 'function') { done(); return }
  const options: KeyframeAnimationOptions = sliding
    ? { fill: leaving ? 'forwards' : 'none', duration: leaving ? 240 : 320,
        easing: leaving ? 'ease-in' : 'cubic-bezier(0.22, 0.68, 0.28, 1)' }
    : { duration: leaving ? 240 : 220, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }
  const opacity = leaving ? [alpha, 0] : [0, 1]
  const transform = sliding
    ? ['translateY(100%)', start]
    : [`translateY(${spacing.section}px) scale(0.98)`, 'translateY(0) scale(1)']
  if (leaving) transform.reverse()
  let animations: Animation[]
  try {
    // 遮罩祖先改变透明度会隔断 backdrop-filter 对页面的采样。
    animations = [
      backdrop.animate({ opacity }, { ...options, duration: leaving ? options.duration : 160 }),
      panel.animate(sliding ? { transform } : { opacity, transform }, options),
    ]
  } catch (_) { done(); return }
  element.__modalMotion = animations
  Promise.all(animations.map(animation => animation.finished.catch(() => {}))).then(() => {
    if (element.__modalMotion !== animations) return
    element.__modalMotion = undefined
    done()
  })
}
// #endif

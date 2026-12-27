/** H5 鼠标滚轮和触控板。滚动长文案时，本次手势剩余的惯性不再用来翻页。 */
export function bindVerticalWheel(root: HTMLElement, step: (direction: number) => void, enabled: () => boolean,
  atEdge: (direction: number) => boolean) {
  let last = -Infinity, distance = 0, paging = false, turned = false
  function wheel(event: WheelEvent) {
    if (!enabled() || event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
    const now = performance.now()
    if (now - last > 180) {
      distance = 0
      turned = false
      paging = atEdge(Math.sign(event.deltaY))
    }
    last = now
    if (!paging) return
    event.preventDefault()
    if (turned) return
    distance += event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? root.clientHeight : 1)
    if (Math.abs(distance) < 38) return
    turned = true
    step(Math.sign(distance))
  }
  root.addEventListener('wheel', wheel, { passive: false })
  return () => root.removeEventListener('wheel', wheel)
}

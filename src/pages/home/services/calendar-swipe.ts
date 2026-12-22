type Point = { clientX: number; clientY: number }

// 内容区按相邻时间段跟手，拖动顶部滑块则按标签定位。页码由各自的候选范围决定。
export function calendarDrag(start: Point, selected: number, last: number, stride: number, tab = -1, now = Date.now) {
  const x = start.clientX, y = start.clientY
  let axis = '', sampleX = x, sampleAt = now(), lastX = x, lastAt = sampleAt
  function position(dx: number) {
    const raw = tab < 0 ? selected - dx / stride : tab + dx / stride
    const low = tab < 0 ? Math.max(0, selected - 1) : 0
    const high = tab < 0 ? Math.min(last, selected + 1) : last
    const bounded = Math.max(low, Math.min(high, raw))
    // 首尾越拉越重，内容区最多露出约 1/8 屏，滑块仍留在底槽内。
    const extra = raw - bounded
    return bounded + extra / (3 + Math.abs(extra) * (tab < 0 ? 8 : 20))
  }
  function move(point: Point) {
    const dx = point.clientX - x, dy = point.clientY - y
    if (!axis && Math.max(Math.abs(dx), Math.abs(dy)) > 6) {
      axis = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'x' : 'y'
    }
    if (axis !== 'x') return null
    const time = now()
    // 刚刚折返时只看折返后的速度，不能被前半程的快甩带走。
    const reversed = (point.clientX - lastX) * (lastX - sampleX) < 0
    if (reversed || time - sampleAt >= 80) { sampleX = lastX; sampleAt = lastAt }
    lastAt = time
    lastX = point.clientX
    return position(dx)
  }
  function release(point: Point) {
    if (axis !== 'x') return selected
    const dx = point.clientX - x, time = now()
    // 只用松手前的速度，停住后松手不沿用此前的惯性。
    const velocity = time - lastAt > 80 ? 0 : (point.clientX - sampleX) / Math.max(16, time - sampleAt)
    if (tab >= 0) return Math.round(Math.max(0, Math.min(last, tab + dx / stride)))
    const flick = Math.abs(dx) >= 24 && velocity * Math.sign(dx) > 0.45
    const distance = Math.abs(dx) >= Math.min(112, stride * 0.28)
    const reversing = velocity * Math.sign(dx) < -0.45 && Math.abs(dx) < stride * 0.55
    if (reversing || (!distance && !flick)) return selected
    return Math.max(0, Math.min(last, selected - Math.sign(dx)))
  }
  return { move, release, moved: () => !!axis }
}

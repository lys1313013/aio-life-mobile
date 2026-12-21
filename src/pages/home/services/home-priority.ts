// 只安排首页自动读取。用户触发的刷新、分页和写入走原调用，不排在后台任务之后。
export type HomeRead = () => Promise<boolean>
type ReadJob = {
  key: string
  run: HomeRead
  cost: number
  external: boolean
  done: () => void
}

// 需要第三方数据的卡片共用两路，给其他业务保留两路。
const externalKeys = new Set(['overview.github', 'overview.read', 'overview.weread', 'overview.leetcode',
  'overview.shanbay', 'overview.duolingo', 'section.github', 'section.weread', 'section.weread-stats'])

export function createHomeQueue(options: {
  priority: (key: string) => number
  order?: (key: string) => number
  settled: (key: string, usable: boolean) => void
  idle: () => void
}) {
  const waiting: ReadJob[] = []
  const running = new Set<ReadJob>()
  let enabled = false
  let scheduled = false

  function launch(job: ReadJob) {
    running.add(job)
    const finish = (usable: boolean) => {
      job.done()
      if (!running.delete(job)) return
      options.settled(job.key, usable)
      kick()
    }
    // 卡片负责本地错误及重试。即使组件被卸载或抛错，也要归还容量。
    Promise.resolve().then(() => running.has(job) && job.run()).then(finish, () => finish(false))
  }
  function runNow(key: string) {
    const index = waiting.findIndex(job => job.key === key)
    if (index >= 0) launch(waiting.splice(index, 1)[0])
  }
  function pump() {
    scheduled = false
    if (!enabled) return
    if (!waiting.length && !running.size) { options.idle(); return }
    const rank = (job: ReadJob) => options.priority(job.key)
    waiting.sort((a, b) => rank(a) - rank(b) || (options.order ? options.order(a.key) - options.order(b.key) : 0))
    let used = 0, background = 0, external = 0
    for (const job of running) {
      used += job.cost
      if (rank(job) > 0) background += job.cost
      if (job.external) external += job.cost
    }
    while (used < 4 && waiting.length) {
      // 时迹和提交各有两个并行读取。当前没有足够容量时仍可安排其他卡片。
      const index = waiting.findIndex(job => used + job.cost <= 4
        && (!job.external || external + job.cost <= 2)
        && (rank(job) === 0 || background + job.cost <= 2))
      if (index < 0) break
      const job = waiting.splice(index, 1)[0]
      used += job.cost
      if (rank(job) > 0) background += job.cost
      if (job.external) external += job.cost
      launch(job)
    }
  }
  function kick() {
    if (!enabled || scheduled) return
    scheduled = true
    void Promise.resolve().then(pump)
  }
  function enqueue(key: string, run: HomeRead, cost = 1) {
    return new Promise<void>(done => {
      if (!enabled) { done(); return }
      waiting.push({ key, run, cost, external: externalKeys.has(key), done })
      kick()
    })
  }
  function stop() {
    enabled = false
    for (const job of waiting.splice(0)) job.done()
    for (const job of running) job.done()
    running.clear()
  }
  return {
    enqueue, kick, runNow, stop,
    start() { enabled = true },
    busy: () => waiting.length > 0 || running.size > 0,
    visiblePending: () => [...waiting, ...running].some(job => options.priority(job.key) === 0),
  }
}

// 首次没有布局回执时按卡片实际列数和骨架高度计算。之后用滚动容器的实测位置校正。
export function initialSectionCount(available: number, columns: number, heights: number[]) {
  let count = 0
  while (count < heights.length && available > 0) {
    const row = heights.slice(count, count + columns)
    available -= Math.max(...row)
    count += row.length
  }
  return count
}

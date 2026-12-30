import { computed, ref } from 'vue'
import { getDateRecords, getTime, todayDate, type Category, type TimeRecord } from '../../../services/dashboard.ts'
import { timeSummary } from '../../../services/dashboard-format.ts'
import { shiftDate } from '../../../services/time-format.ts'
import { homeDataRevision } from '../../../services/home-refresh.ts'
import { homeSectionRefreshSeconds } from './refresh-scheduler.ts'

type Summary = ReturnType<typeof timeSummary>
type Day = { summary: Summary; loadedAt: number }
export type TimeReadMode = 'reuse-preload' | 'refresh-neighbours'
export interface TimePreload {
  shareDay(date: string, pending: ReturnType<typeof getTime>): void
  sharePrevious(date: string, pending: Promise<TimeRecord[]>): void
}
export interface HomeTimeOptions {
  preload?: TimePreload | null
  enqueueNeighbour: (read: () => Promise<boolean>) => void
  canPrefetch: () => boolean
  capture: () => () => boolean
}

// 缓存仅属于本次首页实例。选择日期与已展示日期分离，失败时保留上一份完整内容。
export function useHomeTimeDays(options: HomeTimeOptions) {
  const time = ref(timeSummary([], []))
  const timeDate = ref('')
  const selectedTimeDate = ref('')
  const days = ref<Record<string, Day>>({})
  const pending = new Map<string, Promise<TimeRecord[]>>()
  let categories: Category[] = []
  let revision = -1
  const requestedDate = () => selectedTimeDate.value || todayDate()
  const timeSummaries = computed(() => {
    const summaries: Record<string, Summary> = {}
    for (const date of Object.keys(days.value)) summaries[date] = days.value[date].summary
    if (timeDate.value) summaries[timeDate.value] = time.value
    return summaries
  })

  function clearCache() {
    days.value = {}
    pending.clear()
    categories = []
    revision = -1
  }
  function reset() {
    clearCache()
    timeDate.value = ''
    selectedTimeDate.value = ''
    time.value = timeSummary([], [])
  }
  function syncRevision() {
    const current = homeDataRevision('time')
    if (revision === current) return
    clearCache()
    revision = current
  }
  function remember(date: string, summary: Summary) {
    days.value[date] = { summary, loadedAt: Date.now() }
  }
  function select(date: string) {
    syncRevision()
    selectedTimeDate.value = date === todayDate() ? '' : date
    const cached = days.value[date]
    if (!cached) return false
    time.value = cached.summary
    timeDate.value = date
    return Date.now() - cached.loadedAt < homeSectionRefreshSeconds.time * 1000
  }

  // 先捕获已发出的预取，再等待权限复核；过期的请求不得创建新缓存。
  function prepare(mode?: TimeReadMode) {
    syncRevision()
    const date = requestedDate()
    const preload = mode === 'reuse-preload' ? pending.get(date) : undefined
    if (!preload) pending.delete(date)
    return async () => {
      const reading = preload ? preload.then(records => ({ categories, records })) : getTime(date)
      options.preload?.shareDay(date, reading)
      const data = await reading
      return () => {
        if (date !== requestedDate()) return false
        if (mode === 'refresh-neighbours') {
          days.value = {}
          pending.clear()
        }
        categories = data.categories
        const summary = timeSummary(categories, data.records)
        remember(date, summary)
        time.value = summary
        timeDate.value = date
        return true
      }
    }
  }

  function neighbours(date: string) {
    return [shiftDate(date, -1), shiftDate(date, 1)].filter(day => day <= todayDate())
  }
  function prefetchTimeNeighbours() {
    const date = timeDate.value
    if (!date || date !== requestedDate() || !options.canPrefetch()) return
    const version = revision
    const visible = options.capture()
    const current = () => visible() && version === revision && version === homeDataRevision('time') && options.canPrefetch()
    const adjacent = neighbours(date)
    days.value = Object.fromEntries(Object.entries(days.value).filter(([day]) => day === date || adjacent.includes(day)))
    for (const day of adjacent) {
      if (days.value[day] || pending.has(day)) continue
      options.enqueueNeighbour(async () => {
        if (!current() || date !== timeDate.value || days.value[day] || pending.has(day)) return false
        const preload = getDateRecords(day, true)
        pending.set(day, preload)
        options.preload?.sharePrevious(day, preload)
        try {
          const records = await preload
          if (pending.get(day) === preload && current() && neighbours(timeDate.value).includes(day)) {
            remember(day, timeSummary(categories, records))
          }
        } catch {
          // 只有用户实际翻到该日才显示预取失败。
        } finally {
          if (pending.get(day) === preload) pending.delete(day)
        }
        return false
      })
    }
  }
  return { time, timeDate, selectedTimeDate, timeSummaries, requestedDate, select, prepare, prefetchTimeNeighbours,
    pause: () => pending.clear(), reset }
}

import { mergePageResult } from '../../../services/pagination.ts'

export type LedgerKind = 'income' | 'expense'
export type LedgerSort = 'DATE_DESC' | 'DATE_ASC' | 'AMOUNT_ASC' | 'AMOUNT_DESC'
export type FinanceKind = LedgerKind | 'finance'
export type FinanceMetric = 'income' | 'expense' | 'balance'
export type Granularity = 'day' | 'week' | 'month' | 'year'
export type CalendarBucket = { key: string; label: string; startDate: string | null; endDate: string | null; amount: number; future: boolean; income?: number; expense?: number; balance?: number }
export type FinanceCalendar = { granularity: Granularity; date: string | null; today: string; amount: number; buckets: CalendarBucket[]; refreshInterval: number; income?: number; expense?: number; balance?: number }
export const calendarModes: { key: Granularity; label: string }[] = [{ key: 'day', label: '日' }, { key: 'week', label: '周' }, { key: 'month', label: '月' }, { key: 'year', label: '年' }]
export function modesFor(kind: FinanceKind) { return calendarModes.filter(mode => kind === 'expense' || mode.key !== 'day') }
export function chinaDay(now = new Date()) { return new Date(now.getTime() + 8 * 3600000).toISOString().slice(0, 10) }
const storageKey = (kind, owner) => 'aio-life-mobile:home:' + kind + ':granularity:' + owner
export function readCalendarMode(kind: FinanceKind, owner: string, storage: any): Granularity {
  const fallback = kind === 'expense' ? 'day' : 'week'
  if (!owner) return fallback
  try { const value = storage.getStorageSync(storageKey(kind, owner)); return modesFor(kind).some(mode => mode.key === value) ? value : fallback } catch { return fallback }
}
export function saveCalendarMode(kind: FinanceKind, owner: string, mode: Granularity, storage: any) {
  if (!owner || !modesFor(kind).some(item => item.key === mode)) return
  try { storage.setStorageSync(storageKey(kind, owner), mode) } catch { /* 存储受限时本次切换仍可使用。 */ }
}
export function calendarScope(kind: FinanceKind, granularity: Granularity, cursor = '', today = chinaDay()) {
  // 年份选择器只返回 yyyy。切回周或日时与年份箭头一致，从该年一月开始。
  const anchor = cursor.length === 4 ? cursor + '-01' : cursor || today
  const date = granularity === 'year' ? null : anchor.slice(0, granularity === 'month' ? 4 : 7)
  return { kind, key: kind + ':' + granularity + ':' + (date || ''), granularity, date, path: '/home/sections/' + kind + '/calendar?granularity=' + granularity + (date ? '&date=' + date : '') }
}
export type CalendarScope = ReturnType<typeof calendarScope>
export function readCalendar(raw: any, scope): FinanceCalendar {
  if (!raw || raw.granularity !== scope.granularity || raw.date !== scope.date || typeof raw.amount !== 'number' || !Number.isFinite(raw.amount) || !Array.isArray(raw.buckets) || raw.buckets.some(row => !row || typeof row.key !== 'string' || typeof row.amount !== 'number' || !Number.isFinite(row.amount))) throw Error('收支日历数据异常，请重试')
  if (scope.kind === 'finance' && [raw, ...raw.buckets].some(row => ['income', 'expense', 'balance'].some(key => typeof row[key] !== 'number' || !Number.isFinite(row[key])))) throw Error('收支汇总数据异常，请重试')
  return raw
}
function dateISO(date: Date) { return date.toISOString().slice(0, 10) }
export function moveCalendarDate(date: string, granularity: Granularity, delta: number) {
  const year = Number(date.slice(0, 4)), month = Number(date.slice(5, 7)) || 1
  return dateISO(new Date(Date.UTC(year + (granularity === 'month' ? delta : 0), month - 1 + (granularity === 'month' ? 0 : delta), 1)))
}
// 数据区与日期箭头共用可翻范围。年视图已包含所有年份，没有相邻页。
export function calendarPeriods(scope: CalendarScope, today = chinaDay()) {
  const { kind, granularity, date } = scope
  const periods = [scope]
  if (!date) return periods
  const adjacent = (step: number) => calendarScope(kind, granularity, moveCalendarDate(date, granularity, step))
  if (date > (granularity === 'month' ? '1000' : '1000-01')) periods.unshift(adjacent(-1))
  if (date < today.slice(0, date.length)) periods.push(adjacent(1))
  return periods
}
export function calendarTitle(date: string | null) {
  if (!date) return ''
  return date.slice(0, 4) + '年' + (date.length === 4 ? '' : Number(date.slice(5)) + '月')
}
export function calendarPlaceholder(scope, today = chinaDay()): FinanceCalendar {
  const { granularity, date } = scope, buckets: CalendarBucket[] = []
  const start = new Date((date?.length === 4 ? date + '-01' : date || today.slice(0, 4) + '-01') + '-01T00:00:00Z')
  const year = start.getUTCFullYear(), month = start.getUTCMonth()
  const push = (first: Date, end: Date, label: string) => buckets.push({ key: dateISO(first), startDate: dateISO(first), endDate: dateISO(end), amount: 0, income: 0, expense: 0, balance: 0, label, future: dateISO(first) > today })
  if (granularity === 'day' || granularity === 'week') {
    const end = new Date(Date.UTC(year, month + 1, 1)), cursor = new Date(start)
    while (cursor < end) {
      const first = new Date(cursor), step = granularity === 'day' ? 1 : 7 - ((cursor.getUTCDay() + 6) % 7)
      cursor.setUTCDate(cursor.getUTCDate() + step)
      if (cursor > end) cursor.setTime(end.getTime())
      push(first, cursor, granularity === 'day' ? String(first.getUTCDate()) : '第' + (buckets.length + 1) + '周')
    }
  } else if (granularity === 'month') {
    for (let index = 0; index < 12; index++) push(new Date(Date.UTC(year, index, 1)), new Date(Date.UTC(year, index + 1, 1)), (index + 1) + '月')
  } else push(new Date(Date.UTC(year, 0, 1)), new Date(Date.UTC(year + 1, 0, 1)), year + '年')
  return { granularity, date, today, amount: 0, income: 0, expense: 0, balance: 0, buckets, refreshInterval: 300 }
}
export function isEmptyFuture(bucket: CalendarBucket) {
  return bucket.future && !bucket.amount && !bucket.income && !bucket.expense
}
export function calendarMoney(amount: number, compact = false) {
  // 显式格式化，适配小程序运行时的 Intl 支持。
  const fixed = amount.toFixed(2)
  if (compact) return fixed.replace(/\.?0+$/, '')
  const parts = fixed.split('.')
  return parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + parts[1]
}
export function calendarPeriod(bucket: CalendarBucket) {
  if (!bucket.startDate || !bucket.endDate) return bucket.label
  const end = new Date(bucket.endDate + 'T00:00:00Z'); end.setUTCDate(end.getUTCDate() - 1)
  const last = dateISO(end)
  return bucket.startDate === last ? last : bucket.startDate + ' — ' + last
}
export function calendarWeekLabel(bucket: CalendarBucket) {
  if (!bucket.startDate) return bucket.label
  const monday = new Date(bucket.startDate + 'T00:00:00Z')
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7))
  const sunday = new Date(monday)
  sunday.setUTCDate(sunday.getUTCDate() + 6)
  return dateISO(monday).slice(5).replace('-', '.') + ' ～ ' + dateISO(sunday).slice(5).replace('-', '.')
}
// 路由只携带时段标识；金额和记录由详情页重新查询，不写入 URL 或持久缓存。
export function calendarDetailsUrl(kind: FinanceKind, calendar: FinanceCalendar, bucket: CalendarBucket, initialKind: LedgerKind) {
  const params = { kind, granularity: calendar.granularity, date: calendar.date || '', bucket: bucket.key, initialKind }
  return '/pages/finance/calendar-details?' + Object.entries(params).map(([key, value]) => key + '=' + encodeURIComponent(value)).join('&')
}
export function readCalendarDetailsRoute(options: Record<string, any>) {
  const { kind, granularity, date = '', bucket, initialKind } = options
  if (!['expense', 'income', 'finance'].includes(kind) || !modesFor(kind).some(mode => mode.key === granularity) || typeof bucket !== 'string' || !bucket) throw Error('明细范围无效，请返回重新选择')
  if (granularity !== 'year' && !(granularity === 'month' ? /^[1-9]\d{3}$/ : /^[1-9]\d{3}-(0[1-9]|1[0-2])$/).test(date)) throw Error('明细范围无效，请返回重新选择')
  return { kind: kind as FinanceKind, scope: calendarScope(kind, granularity, date), key: bucket, initialKind: (kind === 'finance' ? initialKind === 'income' ? 'income' : 'expense' : kind) as LedgerKind }
}
const detailPageSize = 20
export function detailQuery(kind: LedgerKind, bucket: CalendarBucket, page = 1, sort: LedgerSort = 'DATE_DESC') {
  if (!bucket.startDate || !bucket.endDate) throw Error('财务日历范围缺少日期')
  const suffix = kind === 'expense' ? ' 00:00:00' : ''
  const params = { page, pageSize: detailPageSize, startTime: bucket.startDate + suffix, endTimeBefore: bucket.endDate + suffix }
  return sort === 'DATE_DESC' ? params : { ...params, sort }
}
export function detailState() { return { items: [], page: 0, hasMore: true, loading: false, loaded: false, error: '' } }
// 明细共用触底分页；错误重试原页，离页与账号切换的响应不回填。
export function createDetailsController(state, fetch, active, commit = (_result) => {}) {
  let version = 0, reloadThrough = 1
  function invalidate() { version++; state.loading = false }
  function reset(retain = false, through = 1) {
    reloadThrough = through
    invalidate(); state.page = 0; state.hasMore = true; state.error = ''
    if (!retain) { state.items = []; state.loaded = false }
  }
  async function load() {
    if (!active() || state.loading || !state.hasMore) return
    const stamp = ++version
    state.loading = true; state.error = ''
    try {
      let items = state.page === 0 ? [] : state.items
      let firstResult
      for (let page = state.page + 1; ; page++) {
        const result = await fetch(page)
        if (!active() || stamp !== version) return
        if (!Array.isArray(result?.items)) throw Error('明细数据异常，请重试')
        if (!firstResult) firstResult = result
        const merged = mergePageResult(items, result)
        items = merged.items
        if (page < reloadThrough && merged.hasMore) continue
        state.items = items
        state.page = page; state.loaded = true
        state.hasMore = merged.hasMore
        reloadThrough = 1
        commit(firstResult)
        break
      }
    } catch (error) {
      if (active() && stamp === version) {
        if (error.name === 'ForbiddenError' || error.name === 'SecondaryLockRequiredError') { state.items = []; state.loaded = false; state.page = 0 }
        state.error = error.message || '加载失败，请重试'
      }
    }
    finally { if (active() && stamp === version) state.loading = false }
  }
  return { load, invalidate, reset }
}

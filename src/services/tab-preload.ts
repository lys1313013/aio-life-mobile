import { shallowRef, watch } from 'vue'
import tabs from './tab-bar.generated.json'
import { session } from './session.ts'
import { cachedMenuAccess } from './menu-access-cache.ts'
import { lockedMenuPaths, matchesNativeMenu } from './life-catalog.ts'
import { menuVisualState } from './menu-visuals.ts'
import { secondaryLock } from './secondary-lock.ts'
import { homeDataRevision } from './home-refresh.ts'
import { pageDataSignature } from './page-refresh-state.ts'
import { todayDate, type Category, type TimeRecord } from './dashboard.ts'
import { shiftDate } from './time-format.ts'

const timePath = 'pages/time/index'
const timeRoutes = ['/' + timePath, '/pages/time/dashboard', '/pages/categories/index']

// 预加载只读现成的授权信息。临时解锁的菜单仍由用户点开，不能提前取数。
function permitted(path: string) {
  const config = cachedMenuAccess()
  if (!session.token || !config || !menuVisualState.ready || menuVisualState.loading || menuVisualState.error
    || secondaryLock.visible || secondaryLock.checking) return false
  const routes = path === timePath ? timeRoutes : ['/' + path]
  return routes.every(url => !lockedMenuPaths(url, config.menus, config.ids).length
    && !menuVisualState.bindingRequiredPaths.some(menu => matchesNativeMenu(url, menu)))
}

function timeVersion() {
  return homeDataRevision('time') + ':' + pageDataSignature(['exerciseRecord', 'menu', 'auth'])
}

function dated(records: TimeRecord[], date: string) {
  return records.map(record => ({ ...record, date: record.date || date }))
}

type FirstDay = {
  date: string
  at: number
  version: string
  access: ReturnType<typeof cachedMenuAccess>
  categories: Category[]
  records: TimeRecord[]
  previous?: Promise<TimeRecord[] | null>
}

// 每个安卓微信窗口独享。首页完成首屏后，每次只注入一个面板，等挂载完成再排下一个。
export function createTabPreload(visited: Record<string, boolean>, idle: () => boolean) {
  let timer: ReturnType<typeof setTimeout> | null = null
  let mounting = ''
  let started = false
  let consumed = false
  let loadingDay: Promise<FirstDay | null> | null = null
  const day = shallowRef<FirstDay | null>(null)
  const allowed = (path: string) => started && idle() && permitted(path)
  function schedule() {
    if (!started || !idle() || timer !== null || mounting || !tabs.some(tab => !visited[tab.pagePath])) return
    timer = setTimeout(() => {
      timer = null
      const next = tabs.find(tab => !visited[tab.pagePath] && allowed(tab.pagePath))
      if (!next) return
      mounting = next.pagePath
      visited[mounting] = true
    }, 100)
  }
  function start() { started = true; schedule() }
  function hold() {
    started = false
    if (timer !== null) clearTimeout(timer)
    timer = null
  }
  function attached(path: string) {
    if (mounting === path) mounting = ''
    schedule()
  }
  function pause() {
    if (timer !== null) clearTimeout(timer)
    timer = null
    loadingDay = null
    day.value = null
  }
  watch(() => session.token, () => {
    started = false
    pause()
  }, { flush: 'sync' })
  watch(() => [menuVisualState.loading, menuVisualState.ready, secondaryLock.visible, secondaryLock.checking], schedule)

  // 首页和时迹读取相同的完整日记录。只交接一次，过期、跨日、写入、权限变更时重新查询。
  function valid(value: FirstDay | null) {
    if (!value || !permitted(timePath) || value.access !== cachedMenuAccess()
      || value.date !== todayDate() || value.version !== timeVersion() || Date.now() - value.at >= 60000) return null
    return value
  }
  function shareDay(date: string, pending: Promise<{ categories: Category[]; records: TimeRecord[] }>) {
    // 首页请求有可能早于原生 onReady。可以先记录请求，挂载仍要等页面就绪。
    // 交接在途数据不需要先挂载其他 Tab。首页尚未展示第一张卡时，用户也可能切到时迹。
    if (consumed || date !== todayDate() || !permitted(timePath)) return
    const version = timeVersion(), access = cachedMenuAccess()
    // 注册在首页 await 之前，确保它接着发起的昨日查询能附到同一份数据上。
    function settle(value: FirstDay | null) {
      if (loadingDay === task) {
        loadingDay = null
        day.value = valid(value)
      }
      return value
    }
    const task = pending.then(({ categories, records }) =>
      settle({ date, categories, records: dated(records, date), at: Date.now(), version, access }), () => settle(null))
    loadingDay = task
  }
  function sharePrevious(date: string, pending: Promise<TimeRecord[]>) {
    const value = day.value
    if (value && date === shiftDate(value.date, -1))
      value.previous = pending.then(rows => dated(rows, date), () => null)
  }
  function takeDay() {
    if (consumed) return null
    consumed = true
    const value = valid(day.value), pending = loadingDay
    day.value = null
    loadingDay = null
    return value ?? pending?.then(valid) ?? null
  }
  return { start, hold, schedule, attached, pause, allowed, day, shareDay, sharePrevious, takeDay }
}

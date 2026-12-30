import { reactive, ref } from 'vue'
import { getOverview, getCard, type OverviewCard } from '../../../services/dashboard.ts'
import { homeCards, homeCardPreferences } from '../../../services/home-cards.ts'
import { homeDataRevision } from '../../../services/home-refresh.ts'
import type { createHomeRefreshScheduler } from './refresh-scheduler.ts'

interface StartupQueue {
  enqueue(key: string, read: () => Promise<boolean>): Promise<void>
  runNow(key: string): void
  measure(): void
}
interface OverviewOptions {
  capture: () => () => boolean
  scheduler: ReturnType<typeof createHomeRefreshScheduler>
  startup: () => StartupQueue | null
  authorize: (paths: string[]) => Promise<void>
  blocked: (paths: string[]) => string
  discardExpired: () => void
  error: (reason: Error) => string
  paused: () => boolean
  readCommits: () => Promise<void> | undefined
  clearCommits: () => void
  clearProfile: () => void
}

const routes: Record<string, string> = {
  EXERCISE: '/pages/records/exercise', GITHUB: '/pages/coding/github', LEETCODE: '/pages/coding/leetcode',
  READ: '/pages/records/weread', WEREAD: '/pages/records/weread', TIME_TRACKER: '/pages/time/index',
}

export function overviewPaths(type: string) { return routes[type] ? [routes[type]] : [] }
function keyOf(type: string) { return 'overview.' + type.toLowerCase() }

// 目录决定哪些概览有资格加载。各卡独立处理在途请求、版本变化、锁到期与刷新周期。
export function useHomeOverview(options: OverviewOptions) {
  const cards = ref<OverviewCard[]>([])
  const overview = reactive({ loading: false, error: '', loaded: false, revision: -1 })
  const githubBound = ref(false)
  const revisions = new Map<string, number>()
  const versions = new Map<string, number>()
  const scheduler = options.scheduler
  const enabled = (type: string) => homeCards.enabled(keyOf(type))

  function pause() {
    overview.loading = false
    for (const card of cards.value) card.loading = false
  }
  function reset() {
    cards.value = []
    Object.assign(overview, { loading: false, error: '', loaded: false, revision: -1 })
    githubBound.value = false
    revisions.clear()
    versions.clear()
  }
  function syncSchedule() {
    for (const card of cards.value) {
      scheduler.set('overview.' + card.type, enabled(card.type) && !card.locked ? card.refreshInterval : 0,
        () => { if (!options.paused()) return loadCard(card) })
    }
  }
  function lock(card: OverviewCard) {
    versions.set(card.type, (versions.get(card.type) ?? 0) + 1)
    Object.assign(card, { value: '', totalValue: '', locked: true, loading: false, error: '' })
    if (card.type === 'GITHUB') options.clearProfile()
    scheduler.set('overview.' + card.type, 0, () => {})
  }
  function discardExpired() {
    for (const card of cards.value) {
      if (!card.locked && options.blocked(overviewPaths(card.type))) lock(card)
    }
  }
  function needsRefresh(card: OverviewCard) {
    const key = 'overview.' + card.type
    return !!card.error || card.locked || revisions.get(card.type) !== homeDataRevision(key) || scheduler.due(key)
  }
  async function loadCard(card: OverviewCard, force = false) {
    const visible = options.capture()
    if (!visible() || !enabled(card.type) || !cards.value.includes(card)) return
    if (card.loading && !force) {
      options.startup()?.runNow(keyOf(card.type))
      return
    }
    card.loading = true
    card.error = ''
    const key = 'overview.' + card.type
    const revision = homeDataRevision(key)
    const version = (versions.get(card.type) ?? 0) + 1
    versions.set(card.type, version)
    const paths = overviewPaths(card.type)
    const owns = () => visible() && version === versions.get(card.type) && cards.value.includes(card)
    const current = () => owns() && enabled(card.type)
    try {
      await options.authorize(paths)
      if (!current()) return
      const data = await getCard(card.type)
      if (!current()) return
      if (options.blocked(paths)) { lock(card); return }
      if (revision !== homeDataRevision(key)) return
      if (!data) throw new Error('卡片数据为空，请重试')
      Object.assign(card, data, { refreshInterval: data.refreshInterval, locked: false })
      revisions.set(card.type, revision)
    } catch (error) {
      if (current()) {
        if (error.name === 'SecondaryLockRequiredError' || options.blocked(paths)) lock(card)
        else if (revision === homeDataRevision(key)) card.error = options.error(error)
      }
    } finally {
      if (owns()) {
        card.loading = false
        syncSchedule()
        scheduler.settled(key)
        if (revision !== homeDataRevision(key)) void loadCard(card, true)
      }
    }
  }
  function startOverviewCard(card: OverviewCard) {
    const queue = options.startup()
    if (!queue) return loadCard(card)
    card.loading = true
    const version = versions.get(card.type)
    const visible = options.capture()
    return queue.enqueue(keyOf(card.type), async () => {
      if (!visible() || !cards.value.includes(card) || version !== versions.get(card.type)) return false
      card.loading = false
      await loadCard(card)
      return !card.error && !card.locked && card.value != null && card.value !== ''
    })
  }

  function directory() {
    const needed = homeCards.enabled('section.github') || homeCardPreferences.items.some(row => row.group === 'overview' && row.isEnabled === 1)
    return needed ? getOverview() : Promise.resolve<OverviewCard[]>([])
  }
  function replaceDirectory(items: OverviewCard[]) {
    githubBound.value = items.some(item => item.type === 'GITHUB')
    if (!githubBound.value) options.clearCommits()
    const previous = new Map(cards.value.map(card => [card.type, card]))
    cards.value = items.filter(item => enabled(item.type))
      .sort((a, b) => homeCards.order(keyOf(a.type)) - homeCards.order(keyOf(b.type)))
      .map(item => Object.assign({}, previous.get(item.type), item, { loading: false, error: '' }))
    for (const type of previous.keys()) {
      if (cards.value.some(card => card.type === type)) continue
      scheduler.set('overview.' + type, 0, () => {})
      revisions.delete(type)
      versions.delete(type)
    }
  }
  async function loadOverview(early?: Promise<OverviewCard[]>, revision = homeDataRevision('overview')) {
    const current = options.capture()
    if (!current() || overview.loading) return
    overview.loading = true
    overview.error = ''
    let reads: Promise<void>[] | undefined
    try {
      await options.authorize([])
      if (!current()) return
      const items = await (early || directory())
      if (!current() || revision !== homeDataRevision('overview')) return
      if (options.blocked([])) { options.discardExpired(); return }
      replaceDirectory(items)
      overview.loaded = true
      overview.revision = revision
      reads = cards.value.map(startOverviewCard)
    } catch (error) {
      if (current()) overview.error = options.error(error)
    } finally {
      if (current()) {
        overview.loading = false
        if (revision !== homeDataRevision('overview')) void loadOverview()
        syncSchedule()
        options.startup()?.measure()
      }
    }
    // 先释放目录加载状态，提交卡和其他概览互不阻塞。
    if (reads && current() && revision === homeDataRevision('overview')) {
      await Promise.all([...reads, githubBound.value ? options.readCommits() : undefined])
    }
  }
  return { cards, overview, githubBound, loadOverview, loadCard, startOverviewCard, directory,
    needsRefresh, discardExpired, syncSchedule, pause, reset }
}

import { reactive, ref } from 'vue'
import { getQuickLinks, getThoughts, type QuickLink, type Thought } from '../../../services/dashboard.ts'
import { homeDataRevision } from '../../../services/home-refresh.ts'
import { readQuickLinks } from '../../../services/life-catalog.ts'
import { useHomeFeeds, type FeedKey } from './use-home-feeds.ts'
import { useHomeTimeDays, type TimeReadMode, type HomeTimeOptions } from './use-home-time-days.ts'
import { useHomeWatched } from './use-home-watched.ts'

interface SectionOptions extends HomeTimeOptions {
  enabled: (key: string) => boolean
  authorize: (key: string) => Promise<void>
  blocked: (key: string) => boolean
  locked: (key: string) => void
  settled: (key: string) => void
  error: (reason: Error) => string
  checkAccess: () => void
}

function emptySection() {
  return { loading: false, error: '', loaded: false, locked: false, revision: -1 }
}

// 六种内容卡共用请求有效期。首次、刷新、续页、局部写入和锁过期共用同一张卡的版本。
export function useHomeSections(options: SectionOptions) {
  const states = reactive({
    time: emptySection(), links: emptySection(), thoughts: emptySection(),
    watched: emptySection(), exercise: emptySection(), commits: emptySection(),
  })
  const versions: Record<string, number> = {}
  const savedQuickLinks = ref<QuickLink[]>([])
  const thoughts = ref<Thought[]>([])
  const days = useHomeTimeDays(options)
  const feeds = useHomeFeeds()
  const tasks = useHomeWatched({
    capture: options.capture,
    changed: () => markEdited('watched'),
    report: message => { states.watched.error = message },
  })

  function version(key: string) { return versions[key] || 0 }
  function invalidate(key: string) {
    versions[key] = version(key) + 1
    states[key].loading = false
    if (key === 'exercise' || key === 'commits') feeds.busy(key).value = false
  }
  function markEdited(key: string) {
    invalidate(key)
    Object.assign(states[key], { loaded: true, error: '', revision: homeDataRevision(key) })
  }
  function clear(key: string) {
    invalidate(key)
    Object.assign(states[key], emptySection())
    if (key === 'time') days.reset()
    if (key === 'links') savedQuickLinks.value = []
    if (key === 'thoughts') thoughts.value = []
    if (key === 'watched') tasks.reset()
    if (key === 'exercise' || key === 'commits') feeds.reset(key)
  }
  function lockSection(key: string) {
    clear(key)
    Object.assign(states[key], { loaded: true, locked: true })
    options.locked(key)
  }
  function pause() {
    days.pause()
    for (const key of Object.keys(states)) invalidate(key)
    if (tasks.rollbackPending()) states.watched.revision = -1
  }
  function reset() {
    for (const key of Object.keys(states)) clear(key)
  }

  // 权限查询和网络读取都可能跨越一次刷新。版本失效后，包括 finally 在内都不能改下一轮。
  function begin(key: string) {
    const visible = options.capture()
    const serial = version(key)
    const revision = homeDataRevision(key)
    const owns = () => visible() && version(key) === serial
    const current = () => owns() && options.enabled(key) && homeDataRevision(key) === revision
    const accept = () => {
      if (!current()) return false
      if (options.blocked(key)) { lockSection(key); return false }
      return true
    }
    return { owns, accept, revision }
  }

  async function loadSection(key: string, force = false, mode?: TimeReadMode) {
    const state = states[key]
    if (!options.enabled(key) || (!force && state.loading)) return
    invalidate(key)
    const request = begin(key)
    if (!request.owns()) return
    state.loading = true
    state.error = ''
    const readTime = key === 'time' ? days.prepare(mode) : null
    try {
      await options.authorize(key)
      if (!request.accept()) return
      if (readTime) {
        const commit = await readTime()
        if (!request.accept()) return
        if (!commit()) { void loadSection('time', true, mode); return }
      } else if (key === 'links') {
        const data = await getQuickLinks()
        if (!request.accept()) return
        savedQuickLinks.value = readQuickLinks(data)
      } else if (key === 'thoughts') {
        const data = await getThoughts()
        if (!request.accept()) return
        thoughts.value = data
      } else if (key === 'watched') {
        const commit = await tasks.read()
        if (!request.accept() || !commit()) return
      } else if (key === 'exercise' || key === 'commits') {
        const commit = await feeds.read(key, false)
        if (!request.accept()) return
        commit()
      }
      Object.assign(state, { locked: false, loaded: true, revision: request.revision })
    } catch (error) {
      if (!request.owns()) return
      if (error.name === 'SecondaryLockRequiredError') lockSection(key)
      else if (request.accept()) state.error = options.error(error)
    } finally {
      if (request.owns()) {
        state.loading = false
        options.settled(key)
        if (request.revision !== homeDataRevision(key)) void loadSection(key, true)
        else if (key === 'time' && !state.error && !state.locked) days.prefetchTimeNeighbours()
      }
    }
  }

  async function loadMore(key: FeedKey) {
    const state = states[key]
    if (!options.enabled(key) || state.loading || state.locked || !feeds.canLoadMore(key)) return
    const request = begin(key)
    if (!request.owns()) return
    if (request.revision !== state.revision) return loadSection(key, true)
    const busy = feeds.busy(key)
    busy.value = true
    feeds.moreErrors[key] = ''
    try {
      await options.authorize(key)
      if (!request.accept()) return
      const commit = await feeds.read(key, true)
      if (request.accept()) commit()
    } catch (error) {
      if (!request.owns()) return
      if (error.name === 'SecondaryLockRequiredError') lockSection(key)
      else if (request.accept()) feeds.moreErrors[key] = options.error(error)
    } finally {
      if (request.owns()) {
        busy.value = false
        options.checkAccess()
        if (request.owns() && request.revision !== homeDataRevision(key)) void loadSection(key, true)
      }
    }
  }

  function changeTimeDate(date: string) {
    if (options.blocked('time')) { lockSection('time'); return }
    if (days.select(date)) {
      // 从缓存切回时，也要废弃上一次翻页仍在途的请求。
      markEdited('time')
      days.prefetchTimeNeighbours()
    } else void loadSection('time', true, 'reuse-preload')
  }
  return { states, feeds, tasks, days, thoughts, savedQuickLinks, loadSection, loadMore, changeTimeDate,
    markEdited, invalidate, version, clear, lockSection, pause, reset }
}

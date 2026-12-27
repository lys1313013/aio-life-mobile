import { computed, ref } from 'vue'
import { request } from '../../services/api.ts'
import type { AnnualReportVO } from '../../services/api-payload.ts'
import { useDomainPage } from '../../services/domains/page-session.ts'
import { requestUnlock, secondaryLock } from '../../services/secondary-lock.ts'
import { session } from '../../services/session.ts'
import { chapters, keywords, readReport } from './report.ts'
import type { Report } from './report.ts'

export function useReport(onLeave: () => void) {
  const report = ref<Report | null>(null)
  const year = ref<number>()
  const currentYear = ref<number>()
  const loading = ref(false)
  const refreshing = ref(false)
  const error = ref('')
  const contentKey = ref(0)
  const current = ref(0)
  const selectedWord = ref(0)
  const pages = computed(() => report.value ? chapters(report.value, session.user?.nickname?.trim() || '') : [])
  const words = computed(() => report.value ? keywords(report.value) : [])
  const keyword = computed(() => words.value[selectedWord.value])
  let active = false
  let revision = 0
  let expires = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  function cancelExpiry() {
    clearTimeout(timer)
    timer = undefined
    expires = 0
  }

  function clear() {
    cancelExpiry()
    report.value = null
    current.value = 0
    selectedWord.value = 0
    contentKey.value++
  }

  function expire() {
    clear()
    onLeave()
    if (active) void load()
  }

  function canShare() {
    return active && !!report.value && !secondaryLock.visible && (!expires || Date.now() < expires)
  }

  async function load(pull = false) {
    if (!active || (loading.value && pull)) return
    const version = ++revision
    const target = year.value
    const started = Date.now()
    loading.value = true
    refreshing.value = pull
    error.value = ''
    try {
      const data = await request<AnnualReportVO>('/profile/annual-report', 'GET', target ? { year: target } : null)
      if (version !== revision) return
      const next = readReport(data, target)
      const expiry = next.expiresInMillis ? started + next.expiresInMillis : 0
      if (expiry && expiry <= Date.now()) {
        clear()
        throw new Error('菜单解锁已到期，请重试')
      }
      const scene = pages.value[current.value]?.scene
      const word = keyword.value?.word
      cancelExpiry()
      currentYear.value = next.currentYear
      year.value = next.year
      report.value = next
      current.value = Math.max(0, pages.value.findIndex(item => item.scene === scene))
      selectedWord.value = Math.max(0, words.value.findIndex(item => item.word === word))
      if (expiry) {
        expires = expiry
        timer = setTimeout(expire, Math.max(0, expiry - Date.now()))
      }
    } catch (reason) {
      if (version !== revision) return
      if (['ForbiddenError', 'SecondaryLockRequiredError', 'SessionExpiredError'].includes(reason.name)
        || reason.message === '已取消解锁') {
        clear()
        onLeave()
      }
      error.value = reason.message || '年度报告加载失败，请重试'
    } finally {
      if (version === revision) {
        loading.value = false
        refreshing.value = false
      }
    }
  }

  function selectYear(value: number) {
    if (year.value === value && (report.value || loading.value)) return
    clear()
    year.value = value
    void load()
  }

  async function unlock() {
    const path = report.value?.lockedMenuPath
    if (!path || secondaryLock.visible) return
    const version = revision
    try {
      await requestUnlock(path, session.token)
      if (version === revision) await load()
    } catch (reason) {
      if (version === revision && reason.message !== '已取消解锁')
        uni.showToast({ title: reason.message || '解锁失败，请重试', icon: 'none' })
    }
  }

  useDomainPage(refresh => {
    active = true
    if (refresh) void load()
  }, reset => {
    active = false
    revision++
    refreshing.value = false
    loading.value = false
    onLeave()
    if (reset || expires) {
      clear()
      error.value = ''
    }
    if (reset) {
      year.value = undefined
      currentYear.value = undefined
    }
  })

  return { report, year, currentYear, current, selectedWord, pages, words, keyword, loading, refreshing,
    error, contentKey, selectYear, load, unlock, canShare }
}

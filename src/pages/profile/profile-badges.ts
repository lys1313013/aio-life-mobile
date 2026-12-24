import { computed, ref, shallowRef, watch } from 'vue'
import { request } from '../../services/api.ts'
import type { AchievementOverviewVO } from '../../services/api-payload.ts'
import { iconSource } from '../../services/icon-source.ts'
import { cachedMenuAccess, loadMenuAccess } from '../../services/menu-access-cache.ts'
import { isMenuUnlocked } from '../../services/secondary-lock.ts'
import { session } from '../../services/session.ts'
import {
  badgeUrl, parseOverview, profileBadges, saveWornBadge, sourceLocks, visibleAchievements, waitForWear, type Achievement,
} from '../../services/records/achievement-badges.ts'
import { useBadgeFavorites } from '../../services/records/use-badge-favorites.ts'

export const albumPath = '/profile/achievement'

// 昵称旁的统计标识，和用户主动佩戴的徽章原图分开绘制。
export function champagneStar(dark: boolean) {
  const [ribbon, rim, star] = dark ? ['#ba9a6e', '#eac58c', '#f1d9b4'] : ['#b69361', '#a47433', '#c49453']
  return iconSource(`<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30">
    <path d="M6.9 18.6 4.7 28l5.2-2.1 3.1 3.3 1.35-7.6a11.2 11.2 0 0 1-7.45-3Z" fill="${ribbon}"/>
    <path d="M23.1 18.6 25.3 28l-5.2-2.1-3.1 3.3-1.35-7.6a11.2 11.2 0 0 0 7.45-3Z" fill="${rim}"/>
    <circle cx="15" cy="11.7" r="10.1" stroke="${rim}" stroke-width="2.15" fill="none"/>
    <path d="m15 5.45 1.9 4.05 4.4.5-3.23 3.1.83 4.4-3.9-2.17-3.9 2.17.83-4.4L8.7 10l4.4-.5Z" fill="${star}" stroke="${star}" stroke-linejoin="round" stroke-width=".6"/>
  </svg>`, 21)
}

export function useProfileBadges(activeOwner: () => string) {
  const earned = shallowRef<Achievement[] | null>(null)
  const locks = shallowRef(new Map<string, string[]>())
  const wornCode = ref<string | null>(null)
  const failed = ref(false)
  const denied = ref(false)
  const locked = computed(() => denied.value || !!locks.value.get(albumPath)?.some(path => !isMenuUnlocked(path)))
  const selectedCode = ref('')
  const savingWear = ref(false)
  const badges = computed(() => {
    if (!earned.value || locked.value) return null
    const visible = visibleAchievements(earned.value, locks.value, isMenuUnlocked)
    const { count, worn } = profileBadges(visible, wornCode.value)
    const selected = visible.find(item => item.code === selectedCode.value && item.unlocked && !item.lockedMenuPath)
    return { count, worn, selected, image: worn ? badgeUrl(worn) : '' }
  })
  let revision = 0
  let owner = ''
  let access: ReturnType<typeof cachedMenuAccess> = null

  const selected = computed(() => badges.value?.selected)
  const { favorites, readFavorites, toggleFavorite } = useBadgeFavorites(activeOwner, selected)
  function openWorn() {
    const item = badges.value?.worn
    if (!item || !owner || owner !== activeOwner()) return
    readFavorites()
    selectedCode.value = item.code
  }
  function closeDetail() {
    selectedCode.value = ''
  }
  watch(selected, item => { if (!item) closeDetail() }, { flush: 'sync' })

  async function toggleWear() {
    const item = selected.value
    if (!item || savingWear.value || !owner || owner !== activeOwner()) return
    const v = ++revision
    savingWear.value = true
    try {
      const code = await saveWornBadge(owner, item, item.code !== wornCode.value)
      if (v === revision) wornCode.value = code
    } catch (error) {
      if (v === revision) uni.showToast({ title: error.message || '佩戴保存失败，请重试', icon: 'none' })
    } finally {
      if (v === revision) savingWear.value = false
    }
  }

  function reset() {
    revision++
    closeDetail()
    savingWear.value = false
    owner = ''
    earned.value = null
    locks.value = new Map()
    failed.value = denied.value = false
    access = null
    wornCode.value = null
  }

  async function load() {
    const id = activeOwner()
    if (!id) return
    if (owner !== id || access !== cachedMenuAccess()) reset()
    closeDetail()
    savingWear.value = false
    owner = id
    const v = ++revision
    const current = () => v === revision && activeOwner() === id
    failed.value = false
    try {
      const [config] = await Promise.all([loadMenuAccess(request), waitForWear(id)])
      if (!current()) return
      access = config
      locks.value = sourceLocks(config)
      denied.value = false
      if (locked.value) { earned.value = null; return }
      // “我”只读快照。锁配置在途中变化时，不在后台弹出图鉴的验证框。
      const result = await request<AchievementOverviewVO>('/achievements', 'GET', null, true, null, true)
      if (!current()) return
      if (config !== cachedMenuAccess()) { reset(); failed.value = true; return }
      const snapshot = parseOverview(result)
      wornCode.value = snapshot.wornCode
      earned.value = snapshot.items.filter(item => item.unlocked && !item.lockedMenuPath)
    } catch (error) {
      if (!current()) return
      if (error.name === 'SecondaryLockRequiredError') {
        earned.value = null
        denied.value = true
      } else {
        if (error.name === 'ForbiddenError' || access !== cachedMenuAccess()) reset()
        failed.value = true
      }
    }
  }

  watch(() => session.token, reset, { flush: 'sync' })
  watch(activeOwner, id => {
    if (id) void load()
    else { revision++; closeDetail() }
  }, { flush: 'sync' })
  return { badges, locked, failed, load, selected, openWorn, closeDetail, favorites, toggleFavorite, savingWear, toggleWear }
}

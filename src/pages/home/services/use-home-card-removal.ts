import { computed, ref } from 'vue'
import { homeCards, homeCardPreferences } from '../../../services/home-cards.ts'
import { session } from '../../../services/session.ts'

export function useHomeCardRemoval(available: () => boolean, merged: () => boolean) {
  const cardToHide = ref<{ key: string; title: string; withStats: boolean } | null>(null)
  const hideError = ref('')
  const hidingCard = computed(() => cardToHide.value != null && (!!homeCardPreferences.toggling[cardToHide.value.key]
    || (cardToHide.value.key === 'section.weread' && !!homeCardPreferences.toggling['section.weread-stats'])))

  function openCardActions(key: string) {
    if (!available() || cardToHide.value) return
    const card = homeCardPreferences.items.find(item => item.cardKey === key && item.isEnabled === 1)
    if (!card) return
    hideError.value = ''
    cardToHide.value = { key, title: card.title, withStats: key === 'section.weread' && merged() }
  }

  async function hideCard() {
    const card = cardToHide.value
    if (!available() || !card || hidingCard.value) return
    hideError.value = ''
    const owner = session.token
    let statsHidden = false
    try {
      if (card.withStats && merged()) {
        statsHidden = await homeCards.toggle('section.weread-stats', false, { optimistic: false })
        if (!statsHidden) throw Error('阅读统计移除失败，请重试')
      }
      if (session.token !== owner) return
      const saved = await homeCards.toggle(card.key, false, { optimistic: false })
      if (!saved) throw Error('移除失败，请重试')
      if (cardToHide.value === card) cardToHide.value = null
    } catch (error) {
      // 合并卡仍然对应两个独立偏好。仅在同一账号内补偿已完成的第一笔写入。
      if (statsHidden && session.token === owner) {
        const restored = await homeCards.toggle('section.weread-stats', true, { optimistic: false }).catch(() => false)
        if (!restored) {
          if (cardToHide.value === card) hideError.value = '仅移除了阅读统计，请重试'
          return
        }
      }
      if (cardToHide.value === card) hideError.value = error.message || '移除失败，请重试'
    }
  }
  return { cardToHide, hideError, hidingCard, openCardActions, hideCard }
}

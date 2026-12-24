import { ref, type ComputedRef } from 'vue';
import { session } from '../session.ts';
import type { Achievement } from './achievement-badges.ts';

export function useBadgeFavorites(owner: () => string, selected: ComputedRef<Achievement | undefined>) {
  const favorites = ref<string[]>([]);
  function storageKey() {
    return 'aio-life-mobile.achievements.favorites.' + owner();
  }
  function readFavorites() {
    try {
      const stored = uni.getStorageSync(storageKey());
      favorites.value = Array.isArray(stored) ? stored.filter(id => typeof id === 'string') : [];
    } catch { favorites.value = []; }
  }
  function toggleFavorite() {
    const item = selected.value;
    if (!item?.unlocked || item.lockedMenuPath || owner() !== session.user?.id) return;
    const next = favorites.value.includes(item.code)
      ? favorites.value.filter(id => id !== item.code) : [...favorites.value, item.code];
    try {
      uni.setStorageSync(storageKey(), next);
      favorites.value = next;
    } catch {
      uni.showToast({ title: '收藏失败，请检查设备存储并重试', icon: 'none' });
    }
  }

  return { favorites, readFavorites, toggleFavorite };
}

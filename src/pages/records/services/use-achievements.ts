import { computed, onUnmounted, ref, watch } from 'vue';
import { onLoad, onShow } from '@dcloudio/uni-app';
import { fetchUser, request } from '../../../services/api.ts';
import { restoreSession, session } from '../../../services/session.ts';
import { createRecordScope } from '../../../services/records/page-scope.ts';
import { loadMenuAccess } from '../../../services/menu-access-cache.ts';
import { requestUnlock, isMenuUnlocked } from '../../../services/secondary-lock.ts';
import { saveWornBadge, sourceLocks, visibleAchievements, waitForWear } from '../../../services/records/achievement-badges.ts';
import { loadOverview, markSeen, type Overview } from './achievements.ts';

export function useAchievements(closePanels: () => void) {
  const snapshot = ref<Overview | null>(null);
  const locks = ref(new Map<string, string[]>());
  const overview = computed(() => {
    const data = snapshot.value;
    if (!data) return null;
    const items = visibleAchievements(data.items, locks.value, isMenuUnlocked);
    return { ...data, items };
  });
  const activeCode = ref('');
  const favorites = ref<string[]>([]);
  const wornCode = computed(() => snapshot.value?.wornCode ?? null);
  const savingWear = ref(false);
  let wearVersion = 0;
  let openWorn = false;
  onLoad(options => { openWorn = options?.worn === '1'; });
  const loading = ref(false);
  const refreshing = ref(false);
  const syncing = ref(false);
  const error = ref('');
  const owner = ref('');
  const selected = computed(() => overview.value?.items.find(item => item.code === activeCode.value));
  const announced = new Set<string>();
  let revision = 0;
  let poll: ReturnType<typeof setTimeout> | null = null;

  function stop() {
    revision++;
    if (poll !== null) clearTimeout(poll);
    poll = null;
    refreshing.value = false;
    loading.value = false;
    syncing.value = false;
  }
  function clear() {
    stop();
    snapshot.value = null;
    locks.value = new Map();
    activeCode.value = '';
    announced.clear();
    error.value = '';
    favorites.value = [];
    savingWear.value = false;
    openWorn = false;
    owner.value = '';
    closePanels();
  }
  const scope = createRecordScope(clear);
  onUnmounted(stop);
  watch(() => session.token, clear, { flush: 'sync' });

  // 本地解锁到期早于服务端，在此期间关闭旧详情并停止待处理的分享。
  watch(selected, item => {
    if (!item || item.lockedMenuPath) activeCode.value = '';
  });

  function storageKey() {
    return 'aio-life-mobile.achievements.favorites.' + owner.value;
  }
  async function toggleWear() {
    const item = selected.value;
    if (savingWear.value || !item?.unlocked || item.lockedMenuPath || owner.value !== session.user?.id) return;
    savingWear.value = true;
    try {
      const code = await scope.wait(saveWornBadge(owner.value, item, wornCode.value !== item.code));
      wearVersion++;
      if (snapshot.value) snapshot.value.wornCode = code;
    } catch (e) {
      if (e.name !== 'PageInactiveError') uni.showToast({ title: e.message || '佩戴保存失败，请重试', icon: 'none' });
    } finally {
      savingWear.value = false;
    }
  }

  async function readSnapshot(v: number, refresh = false) {
    const before = wearVersion;
    const result = await scope.wait(loadOverview(refresh));
    if (v !== revision) return;
    // 回算、轮询的旧请求可更新进度，但不能撤销其间已保存的佩戴选择。
    if (before !== wearVersion) result.wornCode = wornCode.value;
    snapshot.value = result;
  }
  function toggleFavorite() {
    const item = selected.value;
    if (!item?.unlocked || item.lockedMenuPath || owner.value !== session.user?.id) return;
    const next = favorites.value.includes(item.code)
      ? favorites.value.filter(id => id !== item.code) : [...favorites.value, item.code];
    try {
      uni.setStorageSync(storageKey(), next);
      favorites.value = next;
    } catch {
      uni.showToast({ title: '收藏失败，请检查设备存储并重试', icon: 'none' });
    }
  }

  async function announce(data: Overview) {
    const currentOwner = owner.value;
    const codes = data.items.filter(item => !item.lockedMenuPath && item.unlocked && item.unread && !announced.has(item.code)).map(item => item.code);
    if (!codes.length) return;
    codes.forEach(code => announced.add(code));
    uni.showToast({ title: '新解锁 ' + codes.length + ' 枚徽章', icon: 'none' });
    try {
      await scope.wait(markSeen(codes));
    } catch (e) {
      if (e.name !== 'PageInactiveError' && currentOwner === owner.value) {
        codes.forEach(code => announced.delete(code));
        uni.showToast({ title: '未能标记已读，下拉可重试', icon: 'none' });
      }
    }
  }

  function schedule(v: number, remaining = 12) {
    if (revision !== v) return;
    syncing.value = !!overview.value?.refreshing;
    if (!syncing.value) {
      if (overview.value) void announce(overview.value);
      return;
    }
    if (!remaining) {
      syncing.value = false;
      error.value = '仍在同步，请稍后重试';
      return;
    }
    poll = setTimeout(async () => {
      poll = null;
      if (v !== revision) return;
      try {
        await readSnapshot(v);
        if (v !== revision) return;
        schedule(v, remaining - 1);
      } catch (e) {
        if (v === revision) {
          syncing.value = false;
          error.value = e.message || '进度同步失败';
        }
      }
    }, 3000);
  }

  async function load(pull = false, unlockedSource = false) {
    stop();
    const v = revision;
    loading.value = true;
    refreshing.value = pull;
    error.value = '';
    try {
      const [user, config] = await scope.wait(Promise.all([session.user || fetchUser(), loadMenuAccess(request)]));
      if (v !== revision) return;
      locks.value = sourceLocks(config);
      owner.value = user.id;
      try {
        const stored = uni.getStorageSync(storageKey());
        favorites.value = Array.isArray(stored) ? stored.filter(id => typeof id === 'string') : [];
      } catch { favorites.value = []; }
      if (!overview.value) {
        await scope.wait(waitForWear(user.id));
        if (v !== revision) return;
        await readSnapshot(v);
        if (v !== revision) return;
      }
      if (openWorn) {
        openWorn = false;
        const worn = overview.value?.items.find(item => item.code === wornCode.value);
        if (worn?.unlocked && !worn.lockedMenuPath) activeCode.value = worn.code;
      }
      if (v !== revision) return;
      if (unlockedSource || !overview.value?.refreshing) {
        await readSnapshot(v, true);
        if (v !== revision) return;
      }
      schedule(v);
    } catch (e) {
      if (v === revision) error.value = e.message || '图鉴加载失败';
    } finally {
      if (v === revision) {
        loading.value = false;
        refreshing.value = false;
      }
    }
  }

  let unlocking = false;
  async function choose(code: string) {
    if (unlocking) return;
    const item = overview.value?.items.find(row => row.code === code);
    if (!item) return;
    if (item.lockedMenuPath) {
      unlocking = true;
      try {
        await scope.wait(requestUnlock(item.lockedMenuPath, session.token));
        await load(false, true);
        if (error.value || overview.value?.items.find(row => row.code === code)?.lockedMenuPath) return;
      } catch (e) {
        if (e.name !== 'PageInactiveError' && e.message !== '已取消解锁') uni.showToast({ title: e.message, icon: 'none' });
        return;
      } finally { unlocking = false; }
    }
    activeCode.value = code;
  }

  onShow(() => {
    restoreSession();
    if (session.token) void load();
  });
  return { overview, activeCode, selected, favorites, wornCode, savingWear, loading, refreshing, syncing, error, choose, load, toggleFavorite, toggleWear };
}

import { downloadPublicImage } from '../../../services/attachments.ts';
import { computed, onUnmounted, ref, watch, type ComputedRef } from 'vue';
import { achievementDate, badgeUrl, type Achievement } from './achievements.ts';

export function useAchievementShare(selected: ComputedRef<Achievement | undefined>) {
  const sharing = ref(false);
  const badge = computed(() => {
    const item = selected.value;
    return item?.unlocked && !item.lockedMenuPath ? item : null;
  });
  let revision = 0;
  function reset() {
    revision++;
    sharing.value = false;
  }
  onUnmounted(reset);
  watch([() => badge.value?.code, () => badge.value?.unlockedOn], reset, { flush: 'sync' });

  // #ifdef WEB
  // 在详情打开时准备原图，点击时同步调用系统分享，避免等待网络丢失用户手势。
  let file: File | undefined;
  watch(() => badge.value?.code, (_, __, cleanup) => {
    file = undefined;
    const item = badge.value;
    if (!item || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return;
    const controller = new AbortController();
    cleanup(() => controller.abort());
    downloadPublicImage(badgeUrl(item), { active: () => !controller.signal.aborted })
      .then(async path => {
        try {
          if (controller.signal.aborted) return null;
          return await (await fetch(path, { signal: controller.signal })).blob();
        } finally {
          if (path.startsWith('blob:')) URL.revokeObjectURL(path);
        }
      })
      .then(blob => {
        if (!controller.signal.aborted && blob?.type === 'image/png' && blob.size > 0) {
          file = new File([blob], item.name + '.png', { type: blob.type });
        }
      })
      .catch(() => {}); // 图片不可用时仍可直接分享成就文案。
  }, { immediate: true });
  // #endif

  async function share() {
    const item = badge.value;
    if (!item || sharing.value) return;
    const attempt = revision;
    sharing.value = true;
    try {
      // #ifndef MP-WEIXIN
      const text = ['我解锁了「' + item.name + '」', item.condition, achievementDate(item)].join('\n');
      // #endif
      // #ifdef WEB
      if (typeof navigator.share === 'function') {
        const data: ShareData = { title: item.name, text };
        if (file && navigator.canShare?.({ ...data, files: [file] })) data.files = [file];
        await navigator.share(data);
      } else {
        await new Promise<void>((resolve, reject) => uni.setClipboardData({
          data: text, showToast: false, success: () => resolve(), fail: reject,
        }));
        if (attempt === revision) uni.showToast({ title: '已复制成就文案，可粘贴分享', icon: 'none' });
      }
      // #endif
      // #ifndef WEB
      const path = await downloadPublicImage(badgeUrl(item), { active: () => attempt === revision });
      if (attempt !== revision || !badge.value) return;
      await new Promise<void>((resolve, reject) => {
        // #ifdef MP-WEIXIN
        uni.showShareImageMenu({ path, success: () => resolve(), fail: reject });
        // #endif
        // #ifdef APP
        uni.shareWithSystem({ type: 'image', imageUrl: path, summary: text, success: () => resolve(), fail: reject });
        // #endif
      });
      // #endif
    } catch (error) {
      if (attempt !== revision || error?.name === 'AbortError' || error?.errCode === 1310600
        || /cancel/i.test(error?.errMsg || '')) return;
      uni.showToast({ title: '分享失败，请重试', icon: 'none' });
    } finally {
      if (attempt === revision) sharing.value = false;
    }
  }

  return { share, sharing };
}

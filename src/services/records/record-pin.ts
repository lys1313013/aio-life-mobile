import { reactive } from 'vue';

type PinnableRecord = { id: string; isPinned?: number };

export function useRecordPin(save: (id: string, value: 0 | 1) => Promise<void>) {
  const pending = reactive(new Map<string, 0 | 1>());

  function isPinned(record: PinnableRecord) {
    return (pending.get(record.id) ?? record.isPinned) === 1;
  }

  function isPinning(id: string) {
    return pending.has(id);
  }

  async function togglePin(record: PinnableRecord) {
    if (isPinning(record.id)) return;
    const next = isPinned(record) ? 0 : 1;
    pending.set(record.id, next);
    try {
      await save(record.id, next);
    } catch (error) {
      if (error instanceof Error && error.name === 'PageInactiveError') return;
      const message = error instanceof Error ? error.message : '';
      uni.showToast({ title: message || '更新固定状态失败，请重试', icon: 'none' });
    } finally {
      pending.delete(record.id);
    }
  }

  return { isPinned, isPinning, togglePin };
}

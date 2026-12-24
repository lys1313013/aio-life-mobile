import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { currentPageAccess } from '../../../services/page-refresh.ts';
import { newerId, PAGE_SIZE, type Message } from './conversations.ts';
import { fetchUpdates } from './messages.ts';

// 只有可见的当前会话查询新增记录。游标只由服务端返回页推进，发送回执不能跳过并发来信。
export function useChatUpdates(
  peer: () => string,
  receive: (rows: Message[], markRead: boolean) => void,
) {
  const error = ref('');
  const foreground = ref(true);
  const active = ref(false);
  let generation = 0;
  let cursor = '';
  let delay = 5000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let busy = false;

  function stop() {
    generation++;
    busy = false;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }
  function schedule(wait = delay) {
    if (timer !== undefined) clearTimeout(timer);
    if (!peer() || !cursor || error.value || !foreground.value || !active.value) return;
    timer = setTimeout(() => { void check(); }, wait);
  }
  async function check(markRead = true) {
    const id = peer();
    if (busy || !cursor || !active.value || !foreground.value || !id || currentPageAccess().expired) return;
    const version = generation;
    busy = true;
    error.value = '';
    try {
      const rows = await fetchUpdates(id, PAGE_SIZE, cursor);
      if (version !== generation) return;
      const last = rows.at(-1);
      const advanced = last && newerId(last.id, cursor);
      if (advanced) {
        receive(rows, markRead);
        cursor = last.id;
        delay = 5000;
      } else delay = Math.min(30000, delay * 2);
      schedule(advanced && rows.length === PAGE_SIZE ? 0 : delay);
    } catch (reason) {
      if (version === generation) error.value = reason.message || '新消息加载失败';
    } finally {
      if (version === generation) busy = false;
    }
  }
  function reset(lastId = '') {
    stop();
    cursor = lastId;
    delay = 5000;
    error.value = '';
    schedule();
  }
  function resume() { active.value = true; }
  function suspend() { active.value = false; }
  watch([peer, foreground, active], ([, visible, resumed], [, wasVisible, wasActive]) => {
    stop();
    delay = 5000;
    schedule((visible && !wasVisible) || (resumed && !wasActive) ? 0 : delay);
  }, { flush: 'sync' });
  // #ifdef WEB
  function visibility() { foreground.value = document.visibilityState !== 'hidden'; }
  onMounted(() => {
    visibility();
    document.addEventListener('visibilitychange', visibility);
  });
  onBeforeUnmount(() => document.removeEventListener('visibilitychange', visibility));
  // #endif
  onBeforeUnmount(stop);
  return { error, reset, check, suspend, resume };
}

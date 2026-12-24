import { computed, ref, shallowReactive, watch } from 'vue';
import { mergePageItems, readPageTotal } from '../../../services/pagination.ts';
import { conversationRow, matchesContact, newerId, PAGE_SIZE, type Conversation } from './conversations.ts';
import { fetchConversations, fetchUnreadCount } from './messages.ts';

function bucket(keyword = '', unreadOnly = false) {
  return shallowReactive({
    keyword, unreadOnly, rows: [] as Conversation[], page: 0, more: false, loaded: false,
    loading: false, appending: false, error: '', moreError: '', version: 0,
  });
}
type Bucket = ReturnType<typeof bucket>;
type Change = (rows: Conversation[], target: Bucket) => Conversation[];

function matches(row: Conversation, target: Bucket) {
  return (!target.unreadOnly || row.unread > 0) && matchesContact(row, target.keyword);
}

function remaining(row: Conversation, seen: Conversation) {
  return newerId(row.lastId, seen.lastId) ? Math.max(0, row.unread - seen.unread) : 0;
}

export function useInbox() {
  const all = bucket();
  const unread = bucket('', true);
  const search = [bucket(), bucket('', true)];
  const buckets = [all, unread, ...search];
  const filterIndex = ref(0);
  const keyword = ref('');
  const term = computed(() => keyword.value.trim());
  const refreshing = ref(false);
  const count = ref<number | null>(null);
  const countError = ref('');
  const unreadCount = computed(() => all.more ? count.value :
    all.rows.reduce((sum, row) => sum + row.unread, 0));
  const filters = computed(() => [{ label: '全部' }, { label: '未读', count: unreadCount.value || null }]);
  // 完整收件箱本地即时筛选。跨页筛选交给后端，不能只在首屏上找未读联系人。
  function target(index: number) {
    if (!all.more) return all;
    return term.value ? search[index] : index === 1 ? unread : all;
  }
  const current = computed(() => target(filterIndex.value));
  const pages = computed(() => filters.value.map(({ label }, index) => {
    const page = target(index);
    const rows = (page.loaded ? page.rows : all.rows)
      .filter(row => (!index || row.unread > 0) && matchesContact(row, term.value));
    return {
      label, rows, loaded: page.loaded, loading: page.loading || (!page.loaded && !page.error),
      error: page.error, more: page.more, appending: page.appending, moreError: page.moreError,
      empty: term.value ? '未找到会话' : index ? '暂无未读会话' : '暂无会话',
    };
  }));

  let active = true;
  let countVersion = 0;
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  // 仅记录在途查询期间的写入，防止慢查询恢复已读、已删除或覆盖刚发出的消息。
  const inFlight = new Set<Change[]>();
  function change(apply: Change) {
    for (const pending of inFlight) pending.push(apply);
    for (const page of buckets) {
      if (!page.loaded && page !== all) continue;
      page.rows = apply(page.rows, page);
    }
  }
  function find(id: string) {
    if (!id) return;
    const visible = current.value.rows.find(row => row.id === id);
    if (visible) return visible;
    for (const page of buckets) {
      if (page === current.value) continue;
      const match = page.rows.find(row => row.id === id);
      if (match) return match;
    }
  }
  async function loadCount() {
    const version = ++countVersion;
    countError.value = '';
    try {
      const { count: total } = await fetchUnreadCount();
      if (version !== countVersion) return;
      if (!Number.isSafeInteger(total) || total < 0) throw new Error('未读数异常');
      count.value = total;
    } catch (error) {
      if (version === countVersion) countError.value = error.message || '未读数加载失败';
    }
  }
  function subtract(amount: number) {
    if (!all.more || amount === 0) return;
    countVersion++;
    if (count.value === null) void loadCount();
    else count.value = Math.max(0, count.value - amount);
  }
  function read(seen: Conversation) {
    const row = find(seen.id);
    if (row) subtract(row.unread - remaining(row, seen));
    change(rows => rows.map(item => item.id === seen.id
      ? { ...item, unread: remaining(item, seen) } : item));
  }
  function readAll() {
    countVersion++;
    count.value = 0;
    countError.value = '';
    change(rows => rows.map(row => row.unread > 0 ? { ...row, unread: 0 } : row));
  }
  function remove(id: string) {
    subtract(find(id)?.unread || 0);
    change(rows => rows.filter(row => row.id !== id));
  }
  function upsert(item: Conversation) {
    const before = find(item.id);
    if (before) subtract(before.unread - item.unread);
    change((rows, page) => {
      const result = rows.filter(row => row.id !== item.id);
      if (matches(item, page)) {
        const position = result.findIndex(row => !newerId(row.lastId, item.lastId));
        result.splice(position < 0 ? result.length : position, 0, item);
      }
      return result;
    });
  }

  async function load(page = current.value, more = false) {
    if (!active || page.loading || page.appending || (more && !page.more)) return;
    const version = ++page.version;
    const pending: Change[] = [];
    inFlight.add(pending);
    page.loading = !more;
    page.appending = more;
    page.error = '';
    page.moreError = '';
    try {
      // 删除或标记已读后，先补齐前移到上一页的会话。只在补页成功后推进页码。
      const visible = page.rows.filter(row => matches(row, page));
      const from = more ? Math.min(page.page, Math.floor(visible.length / PAGE_SIZE)) + 1 : 1;
      const end = more ? page.page + 1 : 1;
      let rows = more ? visible : [];
      for (let number = from; number <= end; number++) {
        const result = await fetchConversations(number, PAGE_SIZE, page.unreadOnly, page.keyword);
        if (!active || page.version !== version) return;
        const total = readPageTotal(result.total);
        rows = mergePageItems(rows, result.items.map(conversationRow));
        page.more = total === null ? result.items.length === PAGE_SIZE : rows.length < total && result.items.length > 0;
        page.page = number;
        page.rows = pending.reduce((list, apply) => apply(list, page), rows);
        page.loaded = true;
        if (!page.more) break;
      }
      if (!more && page === all) {
        if (all.more) {
          void loadCount();
          if (current.value !== all) void load(current.value);
        } else {
          countVersion++;
          countError.value = '';
        }
      }
    } catch (error) {
      if (page.version === version) {
        if (more) page.moreError = error.message || '会话加载失败';
        else page.error = error.message || '会话加载失败';
      }
    } finally {
      inFlight.delete(pending);
      if (page.version === version) {
        page.loading = false;
        page.appending = false;
        if (page === current.value || page === all) refreshing.value = false;
      }
    }
  }
  function more(retry = false) {
    const page = current.value;
    if (!page.error && (!page.moreError || retry)) return load(page, true);
  }
  function refresh() {
    refreshing.value = true;
    return load();
  }
  function clearTimer() {
    if (searchTimer !== undefined) clearTimeout(searchTimer);
    searchTimer = undefined;
  }
  watch([term, filterIndex], () => {
    clearTimer();
    refreshing.value = false;
    for (const page of search) {
      if (page.keyword !== term.value) Object.assign(page, bucket(term.value, page.unreadOnly), { version: page.version + 1 });
    }
    const page = current.value;
    if (!active || page === all || page.loaded || page.loading) return;
    if (term.value) searchTimer = setTimeout(() => { void load(page); }, 240);
    else void load(page);
  }, { flush: 'sync' });
  function suspend(clear: boolean) {
    active = false;
    clearTimer();
    countVersion++;
    refreshing.value = false;
    inFlight.clear();
    for (const page of buckets) {
      if (clear) Object.assign(page, bucket('', page.unreadOnly), { version: page.version + 1 });
      else { page.version++; page.loading = false; page.appending = false; }
    }
    if (clear) {
      keyword.value = '';
      filterIndex.value = 0;
      count.value = null;
      countError.value = '';
    }
  }
  function resume() {
    const returning = !active;
    active = true;
    if (returning && !current.value.loaded && !current.value.error) void load();
  }
  return {
    keyword, filters, filterIndex, pages, current, unreadCount, countError, refreshing, loadCount,
    find, load, refresh, more, read, readAll, remove, upsert, suspend, resume, partial: () => all.more,
  };
}

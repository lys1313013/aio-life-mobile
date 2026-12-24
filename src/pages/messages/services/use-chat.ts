import { computed, ref, shallowReactive, shallowRef, watch } from 'vue';
import type { UserBasicInfoVO } from '../../../services/api-payload.ts';
import {
  CHAT_TITLE, SYSTEM_CONVERSATION_ID, PAGE_SIZE, appendUpdates, conversationRow, newerId, prependHistory,
  previewText, type Conversation, type Message,
} from './conversations.ts';
import { fetchHistory, markConversationRead, sendMessage } from './messages.ts';
import { useChatUpdates } from './use-chat-updates.ts';
import type { useInbox } from './use-inbox.ts';

export function useChat(inbox: ReturnType<typeof useInbox>, own: () => string, covered: () => boolean) {
  const peer = shallowRef<Conversation>();
  const receiver = computed(() => peer.value?.id || '');
  const systemConversation = computed(() => receiver.value === SYSTEM_CONVERSATION_ID);
  const chatMessages = shallowRef<Message[]>([]);
  const canReply = computed(() => !systemConversation.value && chatMessages.value.some(item => item.type === 1));
  const historyLoading = ref(false);
  const historyLoaded = ref(false);
  const historyError = ref('');
  const loadingOlder = ref(false);
  const olderError = ref('');
  const beforeId = ref<string>();
  const readError = ref('');
  const reading = shallowReactive(new Map<string, string>());
  const queuedReads = new Set<string>();
  const readBusy = computed(() => reading.has(receiver.value));
  const drafts = shallowReactive(new Map<string, string>());
  const pending = shallowReactive(new Map<string, string>());
  const sendErrors = shallowReactive(new Map<string, { content: string; reason: string }>());
  const sendingPeers = computed(() => new Set(pending.keys()));
  const sending = computed(() => pending.has(receiver.value));
  let revision = 0;
  let scope = 0;
  let active = true;
  let away = false;
  const arrivals = ref(0);
  const updates = useChatUpdates(
    () => historyLoaded.value && !historyLoading.value && !loadingOlder.value && !sending.value &&
      !historyError.value && !covered() ? receiver.value : '',
    receive,
  );

  function setAway(value: boolean) {
    away = value;
    if (!value && arrivals.value > 0) {
      arrivals.value = 0;
      void readConversation();
    }
  }
  function receive(page: Message[], markRead: boolean) {
    const contact = peer.value;
    if (!contact) return;
    const { rows, added } = appendUpdates(chatMessages.value, page);
    if (!added.length) return;
    chatMessages.value = rows;
    const incoming = added.filter(item => item.receiverId === own() && !item.isRead);
    const summary = inbox.find(contact.id) || contact;
    const unread = incoming.filter(item => newerId(item.id, summary.lastId)).length;
    const last = rows[rows.length - 1];
    if (!newerId(summary.lastId, last.id)) updateSummary(summary, last, summary.unread + unread);
    if (away) arrivals.value += incoming.length;
    else if (markRead && incoming.length > 0) void readConversation();
  }

  async function readConversation() {
    const id = receiver.value;
    const last = chatMessages.value.at(-1);
    const row = inbox.find(id);
    if (!id || !row || !last) return;
    const through = reading.get(id);
    if (through) {
      // 一次补收多页时合并已读请求，上一页回执不能清除后续页的新消息。
      if (newerId(last.id, through)) queuedReads.add(id);
      return;
    }
    if (row.unread === 0 && !chatMessages.value.some(item => item.receiverId === own() && !item.isRead)) return;
    const owner = scope;
    const seen = { ...row, lastId: last.id };
    if (newerId(row.lastId, last.id)) {
      seen.unread = Math.min(row.unread, chatMessages.value.filter(item => item.receiverId === own() && !item.isRead).length);
    }
    reading.set(id, last.id);
    readError.value = '';
    try {
      await markConversationRead(id, last.id);
      if (owner !== scope) return;
      inbox.read(seen);
    } catch (error) {
      if (owner === scope && receiver.value === id) readError.value = error.message || '更新已读状态失败';
    } finally {
      if (owner === scope) {
        reading.delete(id);
        if (queuedReads.delete(id) && id === receiver.value && !away && !readError.value) void readConversation();
      }
    }
  }

  function resetHistory() {
    updates.reset();
    arrivals.value = 0;
    away = false;
    revision++;
    chatMessages.value = [];
    beforeId.value = undefined;
    historyLoading.value = false;
    historyLoaded.value = false;
    historyError.value = '';
    loadingOlder.value = false;
    olderError.value = '';
    readError.value = '';
  }
  function leaveConversation() {
    resetHistory();
    peer.value = undefined;
  }
  async function history(older = false) {
    const id = receiver.value;
    if (!active || !id || historyLoading.value || loadingOlder.value || (older && !beforeId.value)) return;
    const version = ++revision;
    const cursor = older ? beforeId.value : undefined;
    const previous = chatMessages.value;
    const busy = older ? loadingOlder : historyLoading;
    const error = older ? olderError : historyError;
    error.value = '';
    busy.value = true;
    try {
      const page = await fetchHistory(id, PAGE_SIZE, cursor);
      if (version !== revision) return;
      // 只保留本次加载期间发出的消息，新查询不会抹掉已确认的发送结果。
      const keep = older ? chatMessages.value : chatMessages.value.slice(previous.length);
      const result = prependHistory(keep, page);
      beforeId.value = result.beforeId;
      chatMessages.value = result.rows;
      historyLoaded.value = true;
      if (!older) {
        updates.reset(page[0]?.id);
        void readConversation();
      }
    } catch (cause) {
      if (version === revision) error.value = cause.message || '消息加载失败';
    } finally {
      if (version === revision) busy.value = false;
    }
  }
  function selectConversation(row: Conversation) {
    if (row.id === receiver.value) return;
    resetHistory();
    peer.value = row;
    void history();
  }
  // 宽屏侧栏可独立刷新。新到消息不算入之前已发出的已读请求。
  watch(() => inbox.find(receiver.value)?.lastId, id => {
    if (!active || !historyLoaded.value || !id || !peer.value) return;
    if (newerId(id, chatMessages.value.at(-1)?.id || null)) void updates.check(false);
  });

  function updateDraft(value: string) {
    const id = receiver.value;
    if (!id || !canReply.value) return;
    if (value) drafts.set(id, value);
    else drafts.delete(id);
  }
  function updateSummary(contact: Conversation, latest: Message, unread: number) {
    inbox.upsert(conversationRow({
      userId: contact.id, username: contact.name, avatarUrl: contact.avatar, lastMessageId: latest.id,
      lastMessage: previewText(latest), time: latest.createTime || null, unreadCount: unread,
    }));
  }
  function applySent(message: Message, contact: Conversation) {
    const current = inbox.find(contact.id) || contact;
    if (contact.id === receiver.value && !chatMessages.value.some(row => row.id === message.id))
      chatMessages.value = [...chatMessages.value, message];
    if (!newerId(current.lastId, message.id)) updateSummary(current, message, current.unread);
  }
  async function sendChat(retry = false) {
    const contact = peer.value;
    const id = receiver.value;
    const draft = drafts.get(id) || '';
    const content = retry ? sendErrors.get(id)?.content : draft.trim();
    if (!contact || !content || sending.value || !canReply.value) return;
    const owner = scope;
    pending.set(id, content);
    if (!retry || draft.trim() === content) drafts.delete(id);
    sendErrors.delete(id);
    try {
      const message = await sendMessage({ receiverId: id, title: CHAT_TITLE, content, type: 1 });
      if (owner === scope) applySent(message, contact);
    } catch (error) {
      if (owner !== scope) return;
      if (!drafts.has(id)) drafts.set(id, retry ? content : draft);
      sendErrors.set(id, { content, reason: error.message || '发送失败，请重试' });
    } finally {
      if (owner === scope) pending.delete(id);
    }
  }

  // #ifndef MP-WEIXIN
  function openSent(message: Message, recipient: UserBasicInfoVO) {
    const id = message.receiverId!;
    const previous = inbox.find(id);
    const row = conversationRow({
      userId: id, username: recipient.nickname || null, avatarUrl: recipient.avatarUrl || null,
      lastMessageId: message.id, lastMessage: previewText(message), time: message.createTime || null,
      unreadCount: previous?.unread || 0,
    });
    inbox.upsert(row);
    resetHistory();
    peer.value = row;
    chatMessages.value = [message];
    historyLoaded.value = true;
    if (previous || inbox.partial()) void history();
    else updates.reset(message.id);
  }
  // #endif

  function deleted(id?: string) {
    const contact = peer.value;
    if (!contact) return;
    revision++;
    loadingOlder.value = false;
    historyLoading.value = false;
    const removed = chatMessages.value.find(row => row.id === id);
    const rows = id ? chatMessages.value.filter(row => row.id !== id) : [];
    chatMessages.value = rows;
    if (!id || (!rows.length && !beforeId.value)) {
      inbox.remove(contact.id);
      drafts.delete(contact.id);
      sendErrors.delete(contact.id);
      leaveConversation();
      return;
    }
    if (!rows.length) { void history(); return; }
    const latest = rows[rows.length - 1];
    const previous = inbox.find(contact.id);
    if (!previous) return;
    const unread = removed?.receiverId === own() && !removed?.isRead ? Math.max(0, previous.unread - 1) : previous.unread;
    if (previous.lastId === id) updateSummary(previous, latest, unread);
    else if (unread !== previous.unread) inbox.upsert({ ...previous, unread });
  }
  function suspend(clear: boolean) {
    active = false;
    updates.suspend();
    revision++;
    historyLoading.value = false;
    loadingOlder.value = false;
    if (clear) {
      scope++;
      reading.clear();
      queuedReads.clear();
      pending.clear();
      leaveConversation();
      drafts.clear();
      sendErrors.clear();
    }
  }
  function resume() {
    active = true;
    updates.resume();
    if (receiver.value && !historyLoaded.value && !historyError.value) void history();
  }
  return {
    receiver, peer, chatMessages, history, historyLoading, historyLoaded, historyError, olderError, loadingOlder,
    beforeId, readBusy, readError, readConversation, selectConversation, leaveConversation,
    systemConversation, canReply, updateDraft, drafts, sendErrors, pending, sendingPeers, sending,
    // #ifndef MP-WEIXIN
    openSent,
    // #endif
    sendChat, deleted, suspend, resume, arrivals, setAway, updateError: updates.error, retryUpdates: updates.check,
  };
}

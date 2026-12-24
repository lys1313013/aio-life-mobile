import { dateLabel, shiftDate } from '../../../services/time-format.ts';
import type { MessageVO, MessageConversationVO } from '../../../services/api-payload.ts';

export const SYSTEM_CONVERSATION_ID = 'system';
export const CHAT_TITLE = 'Chat Message';
export type Message = MessageVO & { id: string };

export function isSystemMessage(item: Message) {
  return item.type === 0;
}

// 微信 text 会单独渲染换行符。只处理列表和确认框的摘要，正文和复制内容保持原样。
export function singleLine(value?: string | null) {
  return (value || '').replace(/\s+/g, ' ').trim();
}

export function messageTitle(item: Message) {
  const title = item.title?.trim();
  return item.content && title && title !== CHAT_TITLE && title !== item.content.trim() ? title : '';
}

export function messageBody(item: Message) {
  return item.content || (item.title?.trim() === CHAT_TITLE ? '' : item.title || '');
}

export function previewText(item: Message) {
  const title = singleLine(messageTitle(item));
  const body = singleLine(messageBody(item));
  const text = !title ? body : !body || item.weeklyStart ? title : title + ' · ' + body;
  // 与 Web 会话摘要的长度一致，长正文不重复传入两个标签页的渲染层。
  const chars = Array.from(text);
  return chars.length > 180 ? chars.slice(0, 180).join('') + '…' : text;
}

export const PAGE_SIZE = 30;

export function messageTime(value?: string | null, detail = false, today = dateLabel(new Date())) {
  if (!value) return '';
  const date = value.slice(0, 10);
  const time = value.slice(11, 16);
  if (date === today) return time;
  const day = date === shiftDate(today, -1) ? '昨天' :
    date.slice(0, 4) === today.slice(0, 4) ? date.slice(5) : date;
  return detail ? day + ' ' + time : day;
}

export function conversationRow(row: MessageConversationVO) {
  const id = row.userId;
  if (!id || typeof id !== 'string' || !Number.isSafeInteger(row.unreadCount) || row.unreadCount < 0)
    throw new Error('会话数据异常，请重试');
  const system = id === SYSTEM_CONVERSATION_ID;
  return {
    id, system, name: system ? '系统通知' : singleLine(row.username) || id,
    avatar: row.avatarUrl || '', last: singleLine(row.lastMessage),
    lastId: row.lastMessageId, time: messageTime(row.time), unread: row.unreadCount,
  };
}
export type Conversation = ReturnType<typeof conversationRow>;

export function matchesContact(row: Conversation, keyword: string) {
  return !keyword || row.name.toLowerCase().includes(keyword.toLowerCase()) ||
    (!row.system && row.id.includes(keyword));
}

// 短页即末页。先从原始降序页取游标，再去重、反转，保留请求期间发出的消息。
export function prependHistory(previous: Message[], page: Message[]) {
  const known = new Set(previous.map(row => row.id));
  const older: Message[] = [];
  for (const row of page) {
    if (typeof row.id !== 'string' || !row.id) throw new Error('消息数据异常，请重试');
    if (!known.has(row.id)) older.push(row);
    known.add(row.id);
  }
  return {
    beforeId: page.length === PAGE_SIZE ? page[page.length - 1].id : undefined,
    rows: older.reverse().concat(previous),
  };
}

// 雪花 ID 始终作为字符串比较，同秒多条也能识别刷新期间的新消息。
export function newerId(id: string | null, other: string | null) {
  return !!id && !!other && (id.length === other.length ? id > other : id.length > other.length);
}

export function timeline(rows: Message[], own: string) {
  const today = dateLabel(new Date());
  let previousTime = NaN;
  let previousDate = '';
  return rows.map(row => {
    const date = row.createTime?.slice(0, 10) || '';
    const time = Date.parse((row.createTime || '').replace(' ', 'T'));
    const separate = isSystemMessage(row) || date !== previousDate ||
      !Number.isFinite(previousTime) || time - previousTime >= 300000;
    previousTime = time;
    previousDate = date;
    const title = messageTitle(row);
    const body = messageBody(row);
    return {
      row, title, body, mine: !isSystemMessage(row) && row.senderId === own,
      stamp: separate ? messageTime(row.createTime, true, today) : '',
      label: '消息操作：' + (title || singleLine(body)).slice(0, 48),
    };
  });
}

// 新消息按 ID 升序到达。发送回执可能先于查询，其中的本地消息按 ID 合并一次。
export function appendUpdates(rows: Message[], updates: Message[]) {
  const known = new Set(rows.map(row => row.id));
  const added = updates.filter(row => {
    if (!row.id || typeof row.id !== 'string') throw new Error('消息数据异常，请重试');
    if (known.has(row.id)) return false;
    known.add(row.id);
    return true;
  });
  if (!added.length) return { rows, added };
  const tail = rows.at(-1);
  if (!tail || newerId(added[0].id, tail.id)) return { rows: rows.concat(added), added };
  const result = rows.concat(added).sort((a, b) => a.id.length - b.id.length || a.id.localeCompare(b.id));
  return { rows: result, added };
}

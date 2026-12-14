import type { MessageVO, UserBasicInfoVO } from '../../../services/api-payload.ts';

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

export function messageTime(value?: string) {
  return (value || '').slice(5, 16);
}

function messageOrder(a: Message, b: Message) {
  const byTime = (a.createTime || '').localeCompare(b.createTime || '');
  // 同一秒内的消息仍按 ID 先后排列，大整数不能转为 number。
  return byTime || a.id.length - b.id.length || a.id.localeCompare(b.id);
}

function conversationId(item: Message, own: string) {
  if (isSystemMessage(item)) return item.receiverId === own ? SYSTEM_CONVERSATION_ID : '';
  if (item.senderId === own) return item.receiverId || '';
  return item.receiverId === own ? item.senderId || '' : '';
}

export function conversationMessages(rows: Message[], own: string, peer: string) {
  return peer ? rows.filter(item => conversationId(item, own) === peer).sort(messageOrder) : [];
}

export function groupConversations(rows: Message[], own: string, users: Record<string, UserBasicInfoVO>) {
  const groups = new Map<string, { id: string; unread: number; latest: Message }>();
  for (const item of rows) {
    const id = conversationId(item, own);
    if (!id) continue;
    const group = groups.get(id) || { id, unread: 0, latest: item };
    if (!item.isRead && item.receiverId === own) group.unread++;
    if (messageOrder(item, group.latest) > 0) group.latest = item;
    groups.set(id, group);
  }
  return Array.from(groups.values())
    .sort((a, b) => messageOrder(b.latest, a.latest))
    .map(({ id, unread, latest }) => ({
      id,
      system: id === SYSTEM_CONVERSATION_ID,
      unread,
      name: id === SYSTEM_CONVERSATION_ID ? '系统通知' : singleLine(users[id]?.nickname) || id,
      avatar: users[id]?.avatarUrl || '',
      last: previewText(latest),
      time: messageTime(latest.createTime),
    }));
}

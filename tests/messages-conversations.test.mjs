import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';
const source = await readFile(new URL('../src/pages/messages/services/conversations.ts', import.meta.url), 'utf8');
const { code } = await transform(source, { loader: 'ts', format: 'esm' });
const { groupConversations, conversationMessages, SYSTEM_CONVERSATION_ID } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const own = '9223372036854775807', peer = '9223372036854775806';
const rows = [
  { id: '3', senderId: own, receiverId: peer, content: '最新回复', createTime: '2026-10-04 10:02:00', isRead: false },
  { id: '1', senderId: peer, receiverId: own, content: '第一条', createTime: '2026-10-04 10:00:00', isRead: false },
  { id: '4', senderId: '8', receiverId: own, content: '另一个会话', createTime: '2026-10-04 11:00:00', isRead: true },
  { id: '2', senderId: peer, receiverId: own, content: '第二条', createTime: '2026-10-04 10:01:00', isRead: false },
  { id: '5', senderId: peer, receiverId: '8', content: '不属于当前用户', createTime: '2026-10-04 12:00:00', isRead: false },
];
test('会话按最新消息排序，末条预览不依赖接口顺序，未读仅统计收件', () => {
  const grouped = groupConversations(rows, own, { [peer]: { nickname: '模拟好友', avatarUrl: '/avatar.png' } });
  assert.deepEqual(grouped.map(item => item.id), ['8', peer]);
  assert.equal(grouped[1].last, '最新回复');
  assert.equal(grouped[1].unread, 2);
  assert.equal(grouped[1].name, '模拟好友');
  assert.equal(grouped[1].avatar, '/avatar.png');
  assert.deepEqual(rows.map(item => item.id), ['3', '1', '4', '2', '5']);
});
test('对话只包含当前用户与联系人的双向消息，按时间升序且保留大整数 ID', () => {
  assert.deepEqual(conversationMessages(rows, own, peer).map(item => item.id), ['1', '2', '3']);
  assert.equal(groupConversations(rows, own, {})[1].name, peer);
});
test('系统通知归入固定会话，不混入用户私信', () => {
  const systemRows = [
    ...rows,
    { id: '9', receiverId: own, title: '系统通知', content: '系统消息', type: 0, createTime: '2026-10-04 09:00:00', isRead: false },
  ];
  const grouped = groupConversations(systemRows, own, { [peer]: { nickname: '模拟好友' } });
  const system = grouped.find(item => item.id === SYSTEM_CONVERSATION_ID);
  assert.equal(system.name, '系统通知');
  assert.equal(system.unread, 1);
  assert.deepEqual(conversationMessages(systemRows, own, SYSTEM_CONVERSATION_ID).map(item => item.id), ['9']);
  assert.deepEqual(conversationMessages(systemRows, own, peer).map(item => item.id), ['1', '2', '3']);
});

test('摘要合并多种换行和空白，长文本有界，原消息和同秒大整数 ID 顺序不变', () => {
  const content = '  模拟书单\r\n\n《山海》\t　第一册\u2028第二册\u2029' + '📚'.repeat(260);
  const sameTime = [
    { ...rows[1], id: own, title: 'Chat Message', content },
    { ...rows[1], id: peer, content: '更早的消息' },
  ];
  const [item] = groupConversations(sameTime, own, { [peer]: { nickname: '模拟\n好友' } });
  assert.equal(item.name, '模拟 好友');
  assert.match(item.last, /^模拟书单 《山海》 第一册 第二册 📚+…$/u);
  assert.equal(Array.from(item.last).length, 181);
  const chat = conversationMessages(sameTime, own, peer);
  assert.deepEqual(chat.map(row => row.id), [peer, own]);
  assert.equal(chat[1].content, content);
  assert.equal(sameTime[0].content, content);
});

test('周报优先展示期次，通知标题和正文去重，私信不显示内部标题', () => {
  const notice = { ...rows[1], type: 0, title: '一周生活分析 · 本期', content: '时迹\n\n运动', weeklyStart: '2026-12-07' };
  const preview = row => groupConversations([row], own, {})[0].last;
  assert.equal(preview(notice), notice.title);
  assert.equal(preview({ ...notice, weeklyStart: null, title: '提醒' }), '提醒 · 时迹 运动');
  assert.equal(preview({ ...rows[1], title: '第一条' }), '第一条');
  assert.equal(preview({ ...rows[1], title: 'Chat Message' }), '第一条');
  assert.equal(preview({ ...rows[1], title: '只有标题', content: '' }), '只有标题');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const { outputFiles } = await build({
  entryPoints: ['src/pages/messages/services/conversations.ts'],
  bundle: true, write: false, format: 'esm',
});
const {
  appendUpdates, conversationRow, matchesContact, messageTime, newerId, prependHistory, previewText, timeline,
  SYSTEM_CONVERSATION_ID, PAGE_SIZE,
} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
const own = '9223372036854775807', peer = '9223372036854775806';
const summary = {
  userId: peer, username: '模拟\n好友', avatarUrl: '/avatar.png', time: '2026-10-04 10:02:00',
  lastMessageId: own, lastMessage: '最新回复\r\n第二行', unreadCount: 2,
};
const received = {
  id: peer, type: 1, senderId: peer, receiverId: own,
  content: '第一条', createTime: '2026-10-04 10:00:00', isRead: false,
};

test('直接使用摘要、昵称、公开头像和整数未读数，过滤昵称与大整数 ID', () => {
  const item = conversationRow(summary);
  assert.equal(item.last, '最新回复 第二行');
  assert.equal(item.lastId, own);
  assert.equal(item.unread, 2);
  assert.equal(item.name, '模拟 好友');
  assert.equal(item.avatar, '/avatar.png');
  assert.ok(matchesContact(item, '好友'));
  assert.ok(matchesContact(item, peer));
  assert.ok(!matchesContact(item, own));
  assert.equal(conversationRow({ ...summary, username: null }).name, peer);
  assert.equal(conversationRow({ ...summary, unreadCount: 0 }).unread, 0);
  for (const unreadCount of ['1', null, -1, 0.1]) assert.throws(() => conversationRow({ ...summary, unreadCount }));
  assert.throws(() => conversationRow({ ...summary, userId: 3 }));
});
test('系统通知使用固定名称，用户搜索不会混入系统 ID', () => {
  const item = conversationRow({ ...summary, userId: SYSTEM_CONVERSATION_ID });
  assert.equal(item.name, '系统通知');
  assert.ok(item.system);
  assert.ok(!matchesContact(item, 'system'));
  assert.ok(matchesContact(item, '通知'));
});
test('降序满页取原始末条游标，去重后升序展示，保留并发回复及同秒 ID 精度', () => {
  const sent = { ...received, id: own, senderId: own, receiverId: peer };
  const page = [sent, received, ...Array.from({ length: PAGE_SIZE - 3 }, (_, i) => ({ ...received, id: String(100 - i) }))];
  page.push(page.at(-1));
  const result = prependHistory([sent], page);
  assert.equal(result.beforeId, page.at(-1).id);
  assert.equal(result.rows.length, PAGE_SIZE - 1);
  assert.deepEqual(result.rows.slice(-2).map(row => row.id), [peer, own]);
  assert.equal(page[0], sent);
  assert.ok(newerId(own, peer));
  assert.ok(newerId('10', '9'));
  assert.equal(prependHistory(result.rows, []).beforeId, undefined);
  assert.equal(prependHistory(result.rows, [received]).beforeId, undefined);
  assert.throws(() => prependHistory([], [{ id: 5 }]));
});
test('本地时间区分今天、昨天、跨年，私信跨五分钟才显示下一时间', () => {
  assert.equal(messageTime('2026-01-01 10:02:00', false, '2026-01-01'), '10:02');
  assert.equal(messageTime('2025-12-31 10:02:00', true, '2026-01-01'), '昨天 10:02');
  assert.equal(messageTime('2024-12-31 10:02:00', false, '2026-01-01'), '2024-12-31');
  const items = timeline([received, { ...received, id: own, senderId: own, receiverId: peer },
    { ...received, createTime: '2026-10-04 10:05:00' }], own);
  assert.deepEqual(items.map(item => !!item.stamp), [true, false, true]);
  assert.deepEqual(items.map(item => item.mine), [false, true, false]);
});
test('本地摘要合并多种换行，按码点截断，保留原文和周报标题', () => {
  const content = '  模拟书单\r\n\n《山海》\t　第一册\u2028第二册\u2029' + '📚'.repeat(260);
  const item = { ...received, title: 'Chat Message', content };
  assert.match(previewText(item), /^模拟书单 《山海》 第一册 第二册 📚+…$/u);
  assert.equal(Array.from(previewText(item)).length, 181);
  assert.equal(timeline([item], own)[0].body, content);
  const notice = { ...received, type: 0, title: '一周生活分析 · 本期', content: '时迹\n\n运动', weeklyStart: '2026-12-07' };
  assert.equal(previewText(notice), notice.title);
  assert.equal(previewText({ ...notice, weeklyStart: null, title: '提醒' }), '提醒 · 时迹 运动');
  assert.equal(previewText({ ...received, title: '第一条' }), '第一条');
  assert.equal(previewText({ ...received, title: 'Chat Message' }), '第一条');
  assert.equal(previewText({ ...received, title: '只有标题', content: '' }), '只有标题');
});

test('增量按字符串 ID 合并并发的自己发送回执与对方来信，消费重复页不重绘', () => {
  const first = { ...received, id: '9223372036854775805' };
  const last = { ...received, id: own, senderId: own, receiverId: peer };
  const result = appendUpdates([first, last], [received, received, { ...last }]);
  assert.deepEqual(result.rows, [first, received, last]);
  assert.deepEqual(result.added, [received]);
  assert.equal(appendUpdates(result.rows, [last]).rows, result.rows);
  assert.equal(appendUpdates(result.rows, []).rows, result.rows);
});

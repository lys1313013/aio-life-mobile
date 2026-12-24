// 只生成明确指定用户的会话与降序历史。所有 ID 以字符串传输。
const names = { '2': '模拟好友', '3': '林晓', '4': '很长的昵称\n用来检查较小的屏幕是否还能显示时间与摘要' };
const ok = data => ({ json: { code: 0, message: null, data } });
const peer = row => row.type === 0 ? 'system' : row.senderId === '1' ? row.receiverId : row.senderId;
const compareId = (left, right) => left.length - right.length || left.localeCompare(right);
function history(rows, id) {
  return rows.filter(row => peer(row) === id).sort((a, b) => compareId(b.id, a.id));
}
function summaries(rows, profiles = {}) {
  const items = [...new Set(rows.map(peer))].map(id => {
    const messages = history(rows, id);
    const last = messages[0];
    const content = last.weeklyStart ? last.title : last.content || last.title;
    return {
      userId: id, username: names[id] || null, avatarUrl: null, lastMessageId: last.id,
      lastMessage: Array.from(content).slice(0, 180).join(''), time: last.createTime,
      unreadCount: messages.filter(row => row.receiverId === '1' && !row.isRead).length,
      ...profiles[id],
    };
  });
  items.sort((a, b) => compareId(b.lastMessageId, a.lastMessageId));
  return { items, total: null };
}
function conversationApi(rows, profiles) {
  const handlers = { 'GET /api/message/conversations': () => ok(summaries(rows, profiles)) };
  for (const id of new Set(rows.map(peer)))
    handlers['GET /api/message/conversations/' + id + '/messages'] = request => {
      const params = new URL(request.url()).searchParams;
      const before = params.get('beforeId');
      const after = params.get('afterId');
      const list = history(rows, id);
      const matches = after ? list.reverse().filter(row => compareId(row.id, after) > 0)
        : list.filter(row => !before || compareId(row.id, before) < 0);
      return ok(matches.slice(0, Number(params.get('pageSize'))));
    };
  return handlers;
}
module.exports = { conversationApi, summaries, history };

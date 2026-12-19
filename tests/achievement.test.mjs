import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { transform } from 'esbuild';

const src = await readFile(new URL('../src/pages/records/services/achievements.ts', import.meta.url), 'utf8');
const { code } = await transform(src, { loader: 'ts', format: 'cjs' });
function client(items) {
  const module = { exports: {} };
  const calls = [];
  const api = {
    apiUrl: path => '/api' + path,
    request: async (...args) => {
      calls.push(args);
      return { items, updatedAt: null, failedSources: [], refreshing: false };
    },
  };
  new Function('module', 'require', code)(module, id => {
    assert.equal(id, '../../../services/api.ts');
    return api;
  });
  return { calls, ...module.exports };
}

const base = {
  code: '01', category: '阅读', menuPaths: ['/record/read'], name: '初次翻阅', condition: '读完第 1 本书',
  target: 1, unit: '本', hidden: false, unlocked: false, unread: false, current: null,
};

test('成就快照和刷新共用完整校验，已读按原始字符编号提交', async () => {
  const api = client([base]);
  const item = (await api.loadOverview()).items[0];
  assert.equal(api.badgeUrl(item), '/api/achievement-badges/01.png');
  assert.equal(api.progressText(item), '暂无进度');
  assert.equal(api.progressText({ ...item, current: 0 }), '0 / 1 本');
  await api.loadOverview(true);
  await api.markSeen(['01', '100']);
  assert.deepEqual(api.calls, [
    ['/achievements', 'GET'], ['/achievements/refresh', 'POST'], ['/achievements/seen', 'POST', { codes: ['01', '100'] }],
  ]);
  for (const invalid of [[base, base], [{ ...base, code: 1 }], [{ ...base, current: '0' }], [{ ...base, target: 0 }]]) {
    await assert.rejects(client(invalid).loadOverview(), /成就数据异常/);
  }
});

test('隐藏和来源待验证不泄露徽章、条件及进度，来源待验证不计入历程', async () => {
  const api = client([
    { ...base, hidden: true, current: 1 },
    { ...base, code: '02', lockedMenuPath: '/record/read', current: 1, unlocked: true },
  ]);
  const { items } = await api.loadOverview();
  const visible = api.visibleAchievements(items, new Map(), () => true);
  assert.deepEqual(visible.map(api.titleOf), ['待验证']);
  assert.deepEqual(visible.map(api.progressText), ['点击解锁']);
  assert.deepEqual(api.timeline(items), []);
  for (const item of items) {
    assert.equal(api.badgeUrl(item), '');
    assert.equal(api.ratio(item), 0);
    assert.equal(item.condition, '');
    assert.equal(item.name, '');
  }
});

test('已获得的隐藏成就可回顾，来源锁到期后不再显示', async () => {
  const api = client([{ ...base, code: '63', category: '隐藏成就', hidden: true, unlocked: true, unlockedOn: '2018-02-18' }]);
  const { items } = await api.loadOverview();
  const locks = new Map([['/record/read', ['/record']]]);
  assert.deepEqual(api.visibleAchievements(items, locks, () => false), []);
  const visible = api.visibleAchievements(items, locks, () => true);
  assert.deepEqual(api.timeline(visible).map(item => item.code), ['63']);
  assert.equal(api.badgeUrl(visible[0]), '/api/achievement-badges/63.png');
});

test('历程按获得日期降序分年且不改变图鉴顺序', () => {
  const api = client([]);
  const input = ['2018-02-18', '2024-12-30', '2026-01-01', '2024-12-31'].map((unlockedOn, i) =>
    ({ ...base, code: '0' + (i + 1), unlocked: true, unlockedOn }));
  const sorted = api.timeline(input);
  assert.deepEqual(sorted.map(item => item.code), ['03', '04', '02', '01']);
  assert.deepEqual(api.grouped(sorted, true).map(group => group.title), ['2026', '2024', '2018']);
  assert.equal(api.progressText(input[0]), '2018-02-18');
  assert.equal(api.grouped(input, false)[0].items[0].code, '01');
});

test('父菜单本地解锁到期时同步遮蔽详情和进度，服务端锁始终优先', async () => {
  const api = client([{ ...base, unlocked: true, unread: true, current: 1, unlockedOn: '2026-12-01' }]);
  const [item] = (await api.loadOverview()).items;
  const locks = api.sourceLocks({ ids: ['124'], menus: [{
    path: '/record', meta: { menuId: '124' }, children: [{ path: '/record/read', meta: { menuId: '125' } }],
  }] });
  assert.equal(api.protect(item, locks, () => true), item);
  const guarded = api.protect(item, locks, () => false);
  assert.equal(guarded.lockedMenuPath, '/record');
  assert.equal(guarded.current, null);
  assert.equal(guarded.unlockedOn, null);
  assert.equal(guarded.unlocked, false);
  assert.equal(guarded.unread, false);
  assert.equal(api.protect({ ...item, lockedMenuPath: '/record/read' }, locks, () => true).lockedMenuPath, '/record/read');
});

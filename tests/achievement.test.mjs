import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';
import { transform } from 'esbuild';

const src = await readFile(new URL('../src/pages/records/services/achievements.ts', import.meta.url), 'utf8');
const { code } = await transform(src, { loader: 'ts', format: 'cjs' });
const common = await readFile(new URL('../src/services/records/achievement-badges.ts', import.meta.url), 'utf8');
const require = createRequire(import.meta.url);
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess');
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js');
async function compileShared(android) {
  const context = initScopedPreContext(android ? 'app' : 'h5', {}, android ? 'app-android' : undefined, true);
  const script = preprocess(common, context.preUVueContext, { type: 'js' });
  return (await transform(script, { loader: 'ts', format: 'cjs' })).code;
}
const sharedCode = await compileShared(false);
const androidCode = await compileShared(true);
function client(items, android = false) {
  const shared = { exports: {} };
  const module = { exports: {} };
  const calls = [];
  let wornCode = null;
  const api = {
    apiUrl: path => '/api' + path,
    request: async (...args) => {
      calls.push(args);
      if (args[1] === 'PUT') {
        const code = args[0].split('/')[2];
        if (args[2].worn) wornCode = code;
        else if (wornCode === code) wornCode = null;
        return android && wornCode === null ? {} : { wornCode };
      }
      return { items, wornCode, updatedAt: null, failedSources: [], refreshing: false };
    },
  };
  new Function('module', 'require', android ? androidCode : sharedCode)(shared, id => {
    assert.equal(id, '../api.ts');
    return api;
  });
  new Function('module', 'require', code)(module, id => {
    if (id === '../../../services/records/achievement-badges.ts') return shared.exports;
    assert.equal(id, '../../../services/api.ts');
    return api;
  });
  return { calls, ...shared.exports, ...module.exports };
}

const base = {
  code: '01', category: '阅读', menuPaths: ['/record/read'], name: '初次翻阅', condition: '读完第 1 本书',
  target: 1, unit: '本', hidden: false, unlocked: false, unread: false, current: null,
};

test('Android 省略空的佩戴编号时能读取图鉴及摘下回执，非法编号仍拒绝', async () => {
  const badge = { ...base, unlocked: true };
  const api = client([badge], true);
  const overview = { items: [badge], refreshing: false, failedSources: [] };
  assert.equal(api.parseOverview(overview).wornCode, null);
  assert.equal(await api.saveWornBadge('1', badge, true), '01');
  assert.equal(await api.saveWornBadge('1', badge, false), null);
  for (const wornCode of ['', false, 1, '99']) {
    assert.throws(() => api.parseOverview({ ...overview, wornCode }), /佩戴数据异常/);
  }
});

test('佩戴读取账号快照，保留前导零，公开数量独立统计，锁定来源后隐藏挂件', async () => {
  const first = { ...base, unlocked: true };
  const hidden = { ...first, code: '163', hidden: true };
  const unavailable = { ...first, code: '02', lockedMenuPath: '/record/read' };
  const items = [first, hidden, unavailable, { ...base, code: '03' }];
  const api = client(items);
  const owner = '9223372036854775807';
  const profile = async () => api.profileBadges(items, (await api.loadOverview()).wornCode);
  assert.deepEqual(await profile(), { count: 1, worn: undefined });
  await assert.rejects(api.saveWornBadge(owner, base, true));
  await assert.rejects(api.saveWornBadge(owner, unavailable, true));
  await api.saveWornBadge(owner, first, true);
  assert.equal((await profile()).worn.code, '01');
  await api.saveWornBadge(owner, hidden, true);
  assert.deepEqual(await profile(), { count: 1, worn: hidden });
  const locked = api.visibleAchievements(items, new Map([['/record/read', ['/record']]]), () => false);
  assert.deepEqual(api.profileBadges(locked, '163'), { count: 0, worn: undefined });
  await api.saveWornBadge(owner, hidden, false);
  assert.deepEqual(await profile(), { count: 1, worn: undefined });
  assert.deepEqual(api.calls.filter(call => call[1] === 'PUT'), [
    ['/achievements/01/wear', 'PUT', { worn: true }],
    ['/achievements/163/wear', 'PUT', { worn: true }],
    ['/achievements/163/wear', 'PUT', { worn: false }],
  ]);
  for (const wornCode of ['02', '03', '99', 1, undefined]) {
    assert.throws(() => api.parseOverview({ items, wornCode, failedSources: [], refreshing: false }), /佩戴数据异常/);
  }
});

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

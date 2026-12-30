const { expectAnnouncementOnly } = require('./support/loading');
const { test, expect } = require('./support/test');
const { pullDown, scrollPageToBottom } = require('./gestures');
const { waitForMotion } = require('./support/motion');
const { stableBox } = require('./support/geometry');

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
const ok = data => ({ json: { code: 0, message: null, data } });
const fail = message => ({ json: { code: 1, message, data: null } });
const type = { id: '91', dictType: 'device_type', dictName: '模拟设备类型' };
const lists = [
  { kind: 'dict-types', path: '/api/sysDictType/query', row: '.dict-row', empty: '暂无字典类型' },
  { kind: 'dict-data', path: '/api/sysDictData/query', row: '.dict-row', empty: '暂无字典数据' },
  { kind: 'user-dict', path: '/api/userDictData/admin/query', row: '.user-dict-row', empty: '暂无字典' },
  { kind: 'access', path: '/api/system/logs/access', row: '.access-row', empty: '暂无记录' },
  { kind: 'operation', path: '/api/system/logs/operation', row: '.access-row', empty: '暂无记录' },
  { kind: 'feedback', path: '/api/feedback/admin/list', row: '.admin-card', empty: '暂无记录' },
];
function row(kind, n) {
  const id = String(1000 + n);
  if (kind === 'dict-types') return { id, dictType: 'fixture_' + n, dictName: '模拟类型 ' + n };
  if (kind === 'dict-data') return { ...type, id, dictTypeId: type.id, dictLabel: '模拟数据 ' + n, dictValue: 'value_' + n, isEnabled: 1 };
  if (kind === 'user-dict') return { id, dictType: type.dictType, dictLabel: '模拟设备 ' + n, preset: true, sortOrder: n, isEnabled: 1 };
  if (kind === 'feedback') return { id, title: '模拟反馈 ' + n, feedbackType: 'BUG', status: 'PENDING', userName: '模拟用户', commentCount: 0 };
  return { id, username: '模拟账号 ' + n, success: true, createTime: '2026-10-10 10:10:10',
    ...(kind === 'access' ? { accessType: 'Web' } : { functionName: '模拟操作 ' + n }) };
}
async function openList(page, apiMock, list, handle, extra = {}) {
  const requests = [];
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'admin-pagination-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', roles: ['admin'] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    ...(list.kind === 'dict-data' ? { 'GET /api/sysDictType/query': ok({ items: [type], total: 1 }) } : {}),
    ...(list.kind === 'user-dict' ? { 'GET /api/userDictType/dictTypeEnum': ok([{ value: type.dictType, label: type.dictName }]) } : {}),
    ...extra,
    ['GET ' + list.path]: async request => {
      const query = Object.fromEntries(new URL(request.url()).searchParams);
      requests.push(query);
      const response = requests.length === 1
        ? ok({ items: Array.from({ length: 20 }, (_, i) => row(list.kind, i + 1)), total: 21 })
        : await handle(query, requests.length);
      if (list.kind === 'dict-data' && response.json.code === 0) {
        const data = response.json.data;
        data.typeCounts = query.page === '1' ? (data.total ? [{ dictType: type.dictType, count: data.total }] : []) : null;
      }
      return response;
    },
  });
  await page.goto('/#/pages/admin/index?kind=' + list.kind + (list.kind === 'user-dict' ? '&dictType=' + type.dictType : ''));
  await expect(page.locator('.page-state')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator(list.row)).toHaveCount(20);
  return requests;
}

for (const list of lists) test('分页被刷新替代，失败重试保留内容及空态 ' + list.kind, async ({ page, apiMock }, info) => {
  const more = Promise.withResolvers(), refresh = Promise.withResolvers(), retry = Promise.withResolvers();
  const requests = await openList(page, apiMock, list, async (query, count) => {
    if (query.page === '2') { await more.promise; return ok({ items: [row(list.kind, 21)], total: 21 }); }
    if (count === 3) { await refresh.promise; return fail('模拟刷新失败'); }
    if (count === 4) { await retry.promise; return ok({ items: [], total: 0 }); }
    if (count === 5) return fail('模拟空态刷新失败');
    return ok({ items: [row(list.kind, 22)], total: 1 });
  });
  const state = page.locator('.page-state'), rows = page.locator(list.row);
  const updating = state.getByRole('status', { name: list.kind === 'user-dict' ? '正在更新字典' : '正在更新内容' });
  const refreshing = page.locator('.uni-scroll-view-refresh__spinner');
  const paging = page.getByRole('status', { name: '正在加载更多', exact: true });
  const height = (await stableBox(state)).height;
  try {
    await scrollPageToBottom(page);
    await expect(paging).toBeVisible();
    await expect(state).toHaveAttribute('aria-busy', 'false');
    await expect(updating).toHaveCount(0);
    await expect(refreshing).toHaveCount(0);
    if (list.kind === 'feedback') {
      await expect(page.getByRole('button', { name: '筛选反馈管理', exact: true })).toBeEnabled();
    } else {
      await expect(page.getByRole('button', { name: list.kind.startsWith('dict-') ? '展开搜索' : '查询', exact: true })).toBeEnabled();
      await expect(page.getByRole('button', { name: list.kind.includes('dict') ? '新增' : '导出日志', exact: true })).toBeEnabled();
    }
    await expect(rows).toHaveCount(20);
    await scrollPageToBottom(page);
    await page.screenshot({ path: info.outputPath('paging.png') });
    await pullDown(page, '.mobile-page-scroll');
    await expect(refreshing).toBeVisible();
    await expect(state).toHaveAttribute('aria-busy', 'true');
    await expect(updating).toHaveCount(0);
    await expect(page.locator('.mobile-button-spinner')).toHaveCount(0);
    await expect(paging).toHaveCount(0);
    await expect(rows).toHaveCount(20);
    expect(requests.map(q => q.page)).toEqual(['1', '2', '1']);
    const stale = page.waitForResponse(response => {
      const url = new URL(response.url());
      return url.pathname === list.path && url.searchParams.get('page') === '2';
    });
    more.resolve();
    await (await stale).finished();
    await waitForMotion(page);
    await expect(refreshing).toBeVisible();
    await expect(state).toHaveAttribute('aria-busy', 'true');
    await expect(rows).toHaveCount(20);
    expect((await stableBox(state)).height).toBe(height);
    await page.screenshot({ path: info.outputPath('refresh.png') });
    refresh.resolve();
    await expect(state.getByRole('alert', { name: /模拟刷新失败/ })).toBeVisible();
    await expect(page.locator('.uni-scroll-view-refresher')).toHaveCSS('height', '0px');
    await expect(rows).toHaveCount(20);
    await expect(page.getByRole('button', { name: '重试加载' })).toHaveCount(0);
    await state.getByRole('button', { name: '重试', exact: true }).click();
    await expectAnnouncementOnly(updating);
    await expect(refreshing).toHaveCount(0);
    await expect(paging).toHaveCount(0);
    await expect(rows).toHaveCount(20);
    retry.resolve();
    const empty = state.getByText(list.empty, { exact: true });
    await expect(empty).toBeVisible();
    const emptyHeight = (await stableBox(state)).height;
    await pullDown(page, '.mobile-page-scroll');
    await expect(state.getByRole('alert', { name: /模拟空态刷新失败/ })).toBeVisible();
    await expect(page.locator('.uni-scroll-view-refresher')).toHaveCSS('height', '0px');
    await expect(empty).toBeVisible();
    expect((await stableBox(state)).height).toBe(emptyHeight);
    await pullDown(page, '.mobile-page-scroll');
    await expect(rows).toHaveCount(1);
    await expect(state.getByRole('alert')).toHaveCount(0);
    await expect(state).toHaveAttribute('aria-busy', 'false');
    await expect(page.locator('.uni-scroll-view-refresher')).toHaveCSS('height', '0px');
    expect(requests.map(q => q.page)).toEqual(['1', '2', '1', '1', '1', '1']);
    expect(requests.every(q => q.pageSize === '20')).toBe(true);
  } finally { more.resolve(); refresh.resolve(); retry.resolve(); }
});

test('访问日志分页失败只在底部重试原页，导出失败不干扰列表', async ({ page, apiMock }) => {
  const list = lists.find(item => item.kind === 'access');
  const retry = Promise.withResolvers();
  const requests = await openList(page, apiMock, list, async (_, count) => {
    if (count === 2) return fail('模拟分页失败');
    await retry.promise;
    return ok({ items: [row(list.kind, 21)], total: 21 });
  }, { 'GET /api/system/logs/access/export': { status: 400, ...fail('模拟导出失败') } });
  const rows = page.locator(list.row);
  try {
    await scrollPageToBottom(page);
    await expect(page.getByRole('alert')).toContainText('模拟分页失败');
    await expect(rows).toHaveCount(20);
    await scrollPageToBottom(page);
    expect(requests.map(q => q.page)).toEqual(['1', '2']);
    await page.getByRole('button', { name: '重试加载', exact: true }).click();
    await expect(page.getByRole('status', { name: '正在加载更多' })).toBeVisible();
    await page.getByRole('button', { name: '导出日志', exact: true }).click();
    await expect(page.getByText('导出失败，请重试', { exact: true })).toBeVisible();
    await expect(page.locator('.page-state').getByRole('alert')).toHaveCount(0);
    await expect(rows).toHaveCount(20);
    retry.resolve();
    await expect(rows).toHaveCount(21);
    await scrollPageToBottom(page);
    expect(requests.map(q => q.page)).toEqual(['1', '2', '2']);
  } finally { retry.resolve(); }
});

test('操作日志分页中可以提交新筛选，旧分页失败不影响新列表', async ({ page, apiMock }) => {
  const list = lists.find(item => item.kind === 'operation');
  const old = Promise.withResolvers();
  const requests = await openList(page, apiMock, list, async query => {
    if (query.page === '2') { await old.promise; return fail('旧分页失败'); }
    return ok({ items: [{ ...row(list.kind, 22), username: query.username }], total: 1 });
  });
  try {
    await scrollPageToBottom(page);
    await expect(page.getByRole('status', { name: '正在加载更多' })).toBeVisible();
    await page.getByRole('searchbox', { name: '用户账号', exact: true }).fill('筛选账号');
    await page.getByRole('button', { name: '查询', exact: true }).click();
    await expect(page.locator(list.row)).toHaveCount(1);
    await expect(page.locator(list.row)).toContainText('筛选账号');
    const stale = page.waitForResponse(response => new URL(response.url()).searchParams.get('page') === '2');
    old.resolve();
    await (await stale).finished();
    await waitForMotion(page);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.locator(list.row)).toContainText('筛选账号');
    expect(requests.map(q => q.page)).toEqual(['1', '2', '1']);
    expect(requests[2]).toEqual({ page: '1', pageSize: '20', username: '筛选账号' });
  } finally { old.resolve(); }
});

test('用户字典分页中调整顺序，旧响应不能覆盖已保存的行', async ({ page, apiMock }) => {
  const list = lists.find(item => item.kind === 'user-dict');
  const old = Promise.withResolvers();
  const requests = await openList(page, apiMock, list, async (_, count) => {
    if (count === 2) {
      await old.promise;
      return ok({ items: [row(list.kind, 20), row(list.kind, 21)], total: 21 });
    }
    return ok({ items: [row(list.kind, 21)], total: 21 });
  }, { 'POST /api/userDictData/admin/reSort': ok([{ id: '1020', sortOrder: 19 }, { id: '1019', sortOrder: 20 }]) });
  try {
    await scrollPageToBottom(page);
    await expect(page.getByRole('status', { name: '正在加载更多' })).toBeVisible();
    await page.getByRole('button', { name: /^编辑模拟设备 20，/ }).press('ArrowUp');
    const moved = page.getByRole('button', { name: '编辑模拟设备 20，排序 19，启用', exact: true });
    await expect(moved).toBeVisible();
    const stale = page.waitForResponse(response => new URL(response.url()).searchParams.get('page') === '2');
    old.resolve();
    await (await stale).finished();
    await waitForMotion(page);
    await expect(moved).toBeVisible();
    await expect(page.locator(list.row)).toHaveCount(20);
    await scrollPageToBottom(page);
    await expect(page.locator(list.row)).toHaveCount(21);
    expect(requests.map(q => q.page)).toEqual(['1', '2', '2']);
  } finally { old.resolve(); }
});

test('日志按日期分组，续页保留时分秒和完整账号', async ({ page, apiMock }) => {
  const list = lists.find(item => item.kind === 'access');
  const requests = await openList(page, apiMock, list, () => ok({
    items: [{ ...row('access', 21), createTime: '2026-10-09 23:59:59', success: false }], total: 21,
  }));
  await expect(page.getByText('2026-10-10', { exact: true })).toHaveCount(1);
  await scrollPageToBottom(page);
  const last = page.locator(list.row).filter({ has: page.getByText('模拟账号 21', { exact: true }) });
  await expect(last).toContainText('23:59:59');
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(last.getByRole('img', { name: '失败', exact: true })).toBeVisible();
  await expect(page.getByText('2026-10-09', { exact: true })).toHaveCount(1);
  await expect(page.getByText('2026-10-10', { exact: true })).toHaveCount(1);
  expect(requests.map(q => q.page)).toEqual(['1', '2']);
});

test('反馈卡片区分选择与详情，批量关闭显示数量并经二次确认', async ({ page, apiMock }) => {
  const list = lists.find(item => item.kind === 'feedback');
  const writes = [];
  await openList(page, apiMock, list, () => ok({ items: [], total: 0 }), {
    'POST /api/feedback/admin/batch': request => {
      writes.push(request.postDataJSON());
      return ok(true);
    },
  });
  for (const n of [1, 2]) {
    const card = page.getByRole('group', { name: '模拟反馈 ' + n, exact: true });
    await card.getByRole('button', { name: '选择反馈', exact: true }).click();
    await expect(card.getByRole('button', { name: '取消选择反馈' })).toHaveAttribute('aria-pressed', 'true');
  }
  await expect(page.getByText('已选 2 条', { exact: true })).toBeVisible();
  const batch = page.getByRole('button', { name: '批量关闭反馈', exact: true });
  await expect(batch).toHaveText('批量关闭反馈');
  await batch.click();
  const confirm = page.getByRole('dialog', { name: '批量关闭反馈', exact: true });
  await expect(confirm).toContainText('2 条反馈');
  await confirm.getByRole('button', { name: '取消', exact: true }).click();
  await expect(confirm).toHaveCount(0);
  expect(writes).toEqual([]);
  await batch.click();
  await confirm.getByRole('button', { name: '确定', exact: true }).click();
  await expect(batch).toHaveCount(0);
  expect(writes).toEqual([{ idList: ['1001', '1002'], action: 'CLOSE' }]);
});

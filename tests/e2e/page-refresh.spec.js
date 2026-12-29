const { test, expect } = require('./support/test');
const { pullDown, scrollPageToBottom } = require('./gestures');
const { stableBox } = require('./support/geometry');

async function fixtures(page) {
  const calls = {};
  const timeQueries = {};
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', JSON.stringify({ type: 'string', data: 'fixture-page-refresh' })));
  async function route(path, response) {
    const handler = async route => {
      calls[path] = (calls[path] || 0) + 1;
      const data = typeof response === 'function' ? response(new URL(route.request().url())) : response;
      await route.fulfill({ json: { code: 0, data } });
    };
    await page.route('**/api' + path, handler);
    await page.route('**/api' + path + '?*', handler);
  }
  await route('/auth/secondary-lock/menus', []);
  await route('/user/info', { id: 'fixture-user', nickname: '模拟用户', roles: [] });
  await route('/timeTrackerCategory/all', []);
  await route('/timeRecord/queryByDateRange', url => {
    const date = url.searchParams.get('startDate');
    timeQueries[date] = (timeQueries[date] || 0) + 1;
    return [];
  });
  // 回到前台会重查账号绑定状态，业务请求计数单独验证页面数据是否保留。
  await page.route('**/api/menu/visuals?client=mobile', route =>
    route.fulfill({ json: { code: 0, data: { menus: [], cards: {}, bindingRequiredPaths: [] } } }));
  await route('/userDictType/getByDictType', { dictDetailList: [{ id: 'type', dictLabel: '模拟分类' }] });
  await route('/goals', [{ id: '1', title: '模拟目标', type: 1, status: 'in_progress', isPinned: 0 }]);
  await route('/creative-works/rankings', []);
  const books = Array.from({ length: 35 }, (_, i) => ({ id: String(i + 1), title: '模拟阅读 ' + (i + 1), status: 'in_progress', type: 1 }));
  await route('/read-record/page', url => {
    const current = Number(url.searchParams.get('page') || 1);
    const size = Number(url.searchParams.get('pageSize'));
    const items = url.searchParams.get('statuses') === 'in_progress' ? books : [];
    return { items: items.slice((current - 1) * size, current * size), total: items.length };
  });
  await route('/expense/query', { items: [{ id: '1', bookkeepingAmount: 12, expenseDesc: '模拟支出', expenseDate: '2026-10-05', expenseTime: '12:00:00', expenseTypeId: 'type', payTypeId: 'type' }], total: 1, totalAmount: '12.00' });
  await route('/expense/statisticsByMonth', []);
  return { calls, timeQueries, errors };
}
async function visibility(page, value) {
  // 恢复前台一定会复核绑定。等这次复核结束后再检查业务请求，避免空等或过早断言。
  const checked = value === 'visible' && page.waitForResponse('**/api/menu/visuals?client=mobile');
  await page.evaluate(value => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, value);
  if (checked) {
    const response = await checked;
    expect((await response.json()).code).toBe(0);
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
}
for (const width of [390, 820]) {
  test(`时迹页空态返回浏览器保留当前数据，仅重新预取相邻周 ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { calls, timeQueries, errors } = await fixtures(page);
    await page.goto('/#/pages/time/index');
    await expect(page.getByRole('button', { name: '周视图' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('加载失败，请重试', { exact: true })).toHaveCount(0);
    await expect(page.locator('.time-main-panel')).toHaveAttribute('aria-busy', 'false');
    // 本周、上周、下周预取和十周趋势。
    await expect.poll(() => calls['/timeRecord/queryByDateRange'] || 0).toBe(4);
    const current = await page.locator('.date-value').innerText();
    const next = new Date(current + 'T12:00:00Z');
    next.setUTCDate(next.getUTCDate() - (next.getUTCDay() + 6) % 7);
    const monday = next.toISOString().slice(0, 10);
    next.setUTCDate(next.getUTCDate() + 7);
    const nextDate = next.toISOString().slice(0, 10);
    const queries = { ...timeQueries };
    expect(queries[monday]).toBe(1);
    expect(queries[nextDate]).toBe(1);
    const counts = { ...calls };
    // 离页会清理预取缓存；返回时保留本周和上周，只重新预取下周。
    for (let i = 0; i < 3; i++) {
      await visibility(page, 'hidden'); await visibility(page, 'visible');
      await expect.poll(() => timeQueries[nextDate]).toBe(queries[nextDate] + i + 1);
    }
    expect(timeQueries).toEqual({ ...queries, [nextDate]: queries[nextDate] + 3 });
    expect(calls).toEqual({ ...counts, '/timeRecord/queryByDateRange': counts['/timeRecord/queryByDateRange'] + 3 });
    await expect(page.locator('.date-value')).toHaveText(current);
    await expect(page).toHaveURL(/pages\/time\/index/);
    expect(errors).toEqual([]);
  });
  test(`目标页返回浏览器不刷新；59 分钟保留，60 分钟自动更新 ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const start = new Date('2026-10-05T04:00:00Z');
    await page.clock.setFixedTime(start);
    const { calls, errors } = await fixtures(page);
    await page.goto('/#/pages/tasks/goals');
    await expect(page.locator('.goal-grid')).toContainText('模拟目标');
    await expect(page.getByText('正在更新内容', { exact: true })).toHaveCount(0);
    const before = await stableBox(page.locator('.goal-grid'));
    const count = calls['/goals'];
    for (let i = 0; i < 3; i++) { await visibility(page, 'hidden'); await visibility(page, 'visible'); }
    expect(calls['/goals']).toBe(count);
    expect(await page.locator('.goal-grid').boundingBox()).toEqual(before);
    await visibility(page, 'hidden');
    await page.clock.setFixedTime(new Date(start.getTime() + 59 * 60 * 1000));
    await visibility(page, 'visible');
    expect(calls['/goals']).toBe(count);
    await visibility(page, 'hidden');
    await page.clock.setFixedTime(new Date(start.getTime() + 60 * 60 * 1000));
    await visibility(page, 'visible');
    await expect.poll(() => calls['/goals']).toBe(count + 1);
    await page.getByRole('button', { name: '展开搜索', exact: true }).click();
    await page.getByRole('button', { name: '提交搜索', exact: true }).click();
    await expect.poll(() => calls['/goals']).toBe(count + 2);
    expect(errors).toEqual([]);
  });
  test(`阅读分页返回浏览器保留，手动下拉仍重新加载 ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { calls, errors } = await fixtures(page);
    await page.goto('/#/pages/records/library?kind=read');
    const shelf = page.getByRole('group', { name: '在读', exact: true });
    await expect(shelf.locator('.shelf-book')).toHaveCount(width === 820 ? 8 : 6);
    await expect(shelf.locator('.shelf-count')).toHaveText('35本');
    await shelf.getByRole('button', { name: '查看全部在读记录' }).click();
    await expect(page).toHaveURL(/shelf=in_progress/);
    await expect(page.locator('.shelf-cover[role=button]:visible')).toHaveCount(30);
    const scroll = page.locator('.mobile-page-scroll .uni-scroll-view').last();
    await scrollPageToBottom(page);
    await expect(page.locator('.shelf-cover[role=button]:visible')).toHaveCount(35);
    const count = calls['/read-record/page'];
    await visibility(page, 'hidden'); await visibility(page, 'visible');
    expect(calls['/read-record/page']).toBe(count);
    await expect(page.locator('.shelf-cover[role=button]:visible')).toHaveCount(35);
    await scroll.evaluate(el => { el.scrollTop = 0; });
    await pullDown(page, '.mobile-page-scroll');
    await expect.poll(() => calls['/read-record/page']).toBe(count + 1);
    await expect(page.locator('.shelf-cover[role=button]:visible')).toHaveCount(30);
    expect(errors).toEqual([]);
  });
  test(`财务页面返回浏览器保留组件，不重新请求列表与统计 ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { calls, errors } = await fixtures(page);
    await page.goto('/#/pages/finance/expense');
    await expect(page.locator('.ledger-row')).toContainText('模拟支出');
    const counts = { ...calls };
    for (let i = 0; i < 3; i++) { await visibility(page, 'hidden'); await visibility(page, 'visible'); }
    expect(calls).toEqual(counts);
    await expect(page.locator('.ledger-row')).toContainText('模拟支出');
    expect(errors).toEqual([]);
  });
}

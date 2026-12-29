const { task: mockTask } = require('./task-fixture');
const { test, expect } = require('./support/test');
const { dashboardFixture } = require('./fixtures');
const { pullDown } = require('./gestures');
const spacing = require('../../src/styles/spacing.json');
const pendingRequests = new WeakMap();

function gate() {
  let release;
  const promise = new Promise(resolve => { release = resolve; });
  return { promise, release };
}

async function setup(page) {
  const state = { pending: gate(), failLinks: false, empty: false, profiles: 0, watched: [mockTask({ id: '1', title: '模拟待办：整理本周记录', projectName: '生活计划', isStarred: 1 })] };
  pendingRequests.set(page, state);
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'height-fixture'));
  await page.route(`${test.info().project.use.baseURL}/api/**`, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/user/info') {
      state.profiles++;
      return route.fulfill({ json: { code: 0, data: { id: '1', nickname: '模拟用户' } } });
    }
    // 导航权限检查先完成；延迟门只控制本用例要测量的卡片请求。
    if (path === '/api/auth/secondary-lock/menus') return route.fulfill({ json: { code: 0, data: [] } });
    if (path === '/api/menu/visuals') return route.fulfill({ json: { code: 0, data: { menus: [], cards: {} } } });
    // 概览先完成，让绑定的 GitHub 卡片也进入 loading 后再测量。
    if (path !== '/api/home/cards' && path !== '/api/dashboard/tasks' && !path.startsWith('/api/dashboard/card/')) await state.pending.promise;
    if (path === '/api/quick-nav/my' && state.failLinks) return route.fulfill({ json: { code: 1, message: '模拟加载失败' } });
    let data = dashboardFixture(path) ?? [];
    if (path === '/api/tasks/watched') data = state.watched;
    if (state.empty && ['/api/quick-nav/my', '/api/thought/dashboard'].includes(path)) data = [];
    await route.fulfill({ json: { code: 0, data } });
  });
  return state;
}

function card(page, title) {
  return page.locator('.dashboard-section').filter({ has: page.locator('.section-title').getByText(title, { exact: true }) });
}

function expectLoadedHeights(before, after, width) {
  const limit = width >= 1024 ? 280 : width >= 640 ? 250 : 240;
  expect(after['时迹']).toBe(width >= 1024 ? 270 : width >= 640 ? 240 : 230);
  for (const height of Object.values(after)) expect(height).toBeLessThanOrEqual(limit);
  if (width < 768) {
    // 首次加载按合理行数占位；真实导航/空闪念较少时应收缩，刷新仍保留已有高度。
    for (const title of ['时迹', '待办', '运动', '最近提交']) expect(after[title]).toBe(before[title]);
    expect(after['待办']).toBeGreaterThan(100);
    expect(after['待办']).toBeLessThan(160);
    expect(after['快捷导航']).toBeGreaterThan(100);
    expect(after['快捷导航']).toBeLessThan(190);
    expect(Math.abs(after['闪念'] - before['闪念'])).toBeLessThanOrEqual(12);
    expect(after['闪念']).toBeLessThan(180);
    // 单列运动卡为每个趋势图留足触控高度，初载骨架和实测内容仍须等高。
    const exerciseRows = dashboardFixture('/api/exerciseRecord/dashboardSummary').days.flatMap(day => day.items);
    const inset = spacing.controlMin + spacing.card + 2 * spacing.hairline;
    expect(after['运动']).toBe(inset + exerciseRows.length * spacing.controlMin);
    expect(after['最近提交']).toBeLessThan(210);
  } else {
    expect(after).toEqual(before);
    for (const [title, height] of Object.entries(after)) {
      if (title !== '时迹') expect(height).toBe(limit);
    }
  }
}

async function heights(page) {
  return page.locator('.dashboard-section').evaluateAll(elements => Object.fromEntries(elements.map(element => [
    element.querySelector('.section-title').textContent,
    element.getBoundingClientRect().height,
  ])));
}

test.afterEach(async ({ page }) => {
  pendingRequests.get(page)?.pending.release();
  await page.unrouteAll({ behavior: 'wait' });
});

for (const width of [360, 390, 700, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`home cards size to content and stay stable on refresh ${width} ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ colorScheme: theme });
    const state = await setup(page);
    await page.goto('/#/pages/home/index');
    await expect(page.locator('.dashboard-section').getByRole('status', { name: /^正在加载/ })).toHaveCount(6);
    const before = await heights(page);
    await page.screenshot({ path: info.outputPath('loading.png'), fullPage: true });
    state.pending.release();
    await expect(page.locator('.dashboard-section').getByRole('status', { name: /^正在加载/ })).toHaveCount(0);
    await expect(page.locator('.task-row')).toHaveCount(1);
    const loaded = await heights(page);
    expectLoadedHeights(before, loaded, width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath('loaded.png'), fullPage: true });

    state.pending = gate();
    const profiles = state.profiles;
    await pullDown(page, '.dashboard-scroll');
    await expect.poll(() => state.profiles).toBeGreaterThan(profiles);
    expect(await heights(page)).toEqual(loaded);
    await expect(page.locator('.task-row')).toHaveCount(1);
    state.pending.release();
  });
}

test('home card height survives error, retry and empty content', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 1000 });
  const state = await setup(page);
  state.failLinks = true;
  state.empty = true;
  await page.goto('/#/pages/home/index');
  await expect(page.locator('.dashboard-section').getByRole('status', { name: /^正在加载/ })).toHaveCount(6);
  const before = await heights(page);
  state.pending.release();
  await expect(page.getByRole('button', { name: '重试快捷导航' })).toBeVisible();
  const loaded = await heights(page);
  expectLoadedHeights(before, loaded, 390);
  state.failLinks = false;
  state.pending = gate();
  await page.getByRole('button', { name: '重试快捷导航' }).click();
  await expect(card(page, '快捷导航').getByRole('status', { name: '正在加载快捷导航', exact: true })).toBeVisible();
  expect(await heights(page)).toEqual(loaded);
  state.pending.release();
  await expect(page.getByRole('button', { name: '添加常用功能', exact: true })).toBeVisible();
  expect(await heights(page)).toEqual(loaded);
});

test('single-column watched tasks cap height and keep long content scrollable', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 1000 });
  const state = await setup(page);
  state.watched = Array.from({ length: 8 }, (_, index) => mockTask({ id: String(index + 1), title: `模拟待办 ${index + 1}：整理本周记录并补充需要跟进的项目内容和验收说明`, projectName: '生活计划', isStarred: 1 }));
  state.pending.release();
  await page.goto('/#/pages/home/index');
  await expect(page.locator('.task-row')).toHaveCount(8);
  const tasks = card(page, '待办');
  expect((await tasks.boundingBox()).height).toBeLessThanOrEqual(242);
  await tasks.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('many-tasks.png'), fullPage: true });
  const scroll = tasks.locator('.uni-scroll-view-scrollbar-hidden');
  await scroll.hover();
  await page.mouse.wheel(0, 1000);
  await expect.poll(() => scroll.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
});

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`过期返回首页后台刷新保留内容和高度 ${width} ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ colorScheme: theme });
    const start = new Date('2026-10-05T04:00:00Z');
    await page.clock.install({ time: start });
    const state = await setup(page);
    state.pending.release();
    await page.goto('/#/pages/home/index');
    await expect(page.locator('.task-row')).toHaveCount(1);
    await expect(page.locator('.dashboard-section').getByRole('status', { name: /^正在加载/ })).toHaveCount(0);
    await expect(page.locator('.overview-card .card-progress')).toHaveCount(0);
    await expect(page.locator('.stat-value')).toHaveCount(dashboardFixture('/api/dashboard/tasks').length);
    await expect(page.locator('.quick-link')).toHaveCount(2);
    const before = await heights(page);
    const values = await page.locator('.stat-value').allTextContents();
    await page.locator('uni-tabbar').getByText('我', { exact: true }).click();
    await page.getByRole('button', { name: '设置', exact: true }).click();
    await page.getByRole('button', { name: '关于', exact: true }).click();
    await expect(page).toHaveURL(/pages\/about\/index/);
    state.pending = gate();
    // 从实际加载完成后的浏览器时钟推进，避免 CI 首批请求耗时挤掉一秒余量。
    const currentTime = await page.evaluate(() => Date.now());
    await page.clock.setFixedTime(new Date(currentTime + 60 * 60 * 1000 + 1000));
    await page.getByRole('button', { name: '返回', exact: true }).click();
    await page.getByRole('button', { name: '返回', exact: true }).click();
    await page.locator('uni-tabbar').getByText('首页', { exact: true }).click();
    const updating = page.getByRole('status', { name: '正在更新快捷导航' });
    await expect(updating).toBeVisible();
    await expect(updating.locator('.refresh-dot')).toHaveCount(3);
    const refresh = page.getByRole('button', { name: '刷新快捷导航', exact: true });
    await expect(refresh).toBeDisabled();
    await expect(refresh).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(page.locator('.section-heading .loading-track')).toHaveCount(0);
    await expect(page.locator('.dashboard-section .content-skeleton')).toHaveCount(0);
    await expect(page.locator('.task-row')).toHaveCount(1);
    expect(await heights(page)).toEqual(before);
    expect(await page.locator('.stat-value').allTextContents()).toEqual(values);
    await page.screenshot({ path: info.outputPath('background.png'), fullPage: true });
    state.failLinks = true;
    state.pending.release();
    await expect(page.getByRole('button', { name: /^重试快捷导航：/ })).toBeVisible();
    await expect(updating).toHaveCount(0);
    await expect(refresh).toBeEnabled();
    await expect(refresh).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(page.locator('.quick-link')).toHaveCount(2);
    expect(await heights(page)).toEqual(before);
  });
}

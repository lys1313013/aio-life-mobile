const { task: mockTask } = require('./task-fixture');
const { test, expect } = require('./support/test');
const { dashboardFixture } = require('./fixtures');
const { pullDown } = require('./gestures');
const { homeCardFixture } = require('./home-card-fixture');
const businessPaths = ['/api/goals', '/api/anniversaryRecords', '/api/read-record/page', '/api/membership/list', '/api/movie/page'];
const titles = ['目标', '纪念日', '阅读', '会员', '观影'];
function gate() { let release; const promise = new Promise(resolve => { release = resolve; }); return { promise, release }; }
async function geometry(page) {
  return page.locator('.business-card').evaluateAll(elements => Object.fromEntries(elements.map(el => [el.getAttribute('aria-label'), { height: el.getBoundingClientRect().height, top: el.getBoundingClientRect().top }])));
}

test('平板首页隐藏空待办后紧凑排列，刷新有数据后恢复卡位', async ({ page }, info) => {
  await page.setViewportSize({ width: 820, height: 1100 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'tablet-layout-fixture'));
  const enabled = new Set(['section.time', 'section.links', 'section.watched', 'section.thoughts', 'section.exercise']);
  const cards = homeCardFixture().map(item => ({ ...item, isEnabled: Number(enabled.has(item.cardKey)) }));
  let watched = [];
  await page.route(`${info.project.use.baseURL}/api/**`, route => {
    const path = new URL(route.request().url()).pathname;
    const data = path === '/api/user/info' ? { id: '1', nickname: '模拟用户' }
      : path === '/api/home/cards' ? cards
      : path === '/api/tasks/watched' ? watched
      : dashboardFixture(path) ?? [];
    return route.fulfill({ json: { code: 0, data } });
  });
  await page.goto('/#/pages/home/index');
  const cell = key => page.locator(`[data-card-key="section.${key}"]`);
  await expect(cell('thoughts')).toBeVisible();
  await expect(cell('exercise')).toContainText('跑步');
  await expect(cell('watched')).toBeHidden();
  const time = await cell('time').boundingBox();
  const links = await cell('links').boundingBox();
  const thoughts = await cell('thoughts').boundingBox();
  const exercise = await cell('exercise').boundingBox();
  expect(Math.abs(time.x - thoughts.x)).toBeLessThan(2);
  expect(Math.abs(links.x - exercise.x)).toBeLessThan(2);
  expect(Math.abs(thoughts.y - exercise.y)).toBeLessThan(2);
  await page.screenshot({ path: info.outputPath('tablet-empty-watched.png'), fullPage: true });

  watched = [mockTask({ title: '模拟关注待办', isStarred: 1 })];
  await pullDown(page, '.dashboard-scroll');
  await expect(cell('watched')).toBeVisible();
  const restored = await cell('watched').boundingBox();
  const shifted = await cell('thoughts').boundingBox();
  expect(Math.abs(restored.x - time.x)).toBeLessThan(2);
  expect(Math.abs(shifted.x - links.x)).toBeLessThan(2);
  // 下拉刷新收起时整个内容区仍在移动；同一帧读取两张卡片的位置。
  await expect.poll(() => page.locator('[data-card-key="section.watched"], [data-card-key="section.thoughts"]').evaluateAll(nodes =>
    Math.abs(nodes[0].getBoundingClientRect().top - nodes[1].getBoundingClientRect().top),
  )).toBeLessThan(2);
});
for (const width of [390, 820, 1440]) for (const theme of ['light', 'dark']) {
  test(`所有业务卡片加载、刷新和失败重试保持行高 ${width} ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 1100 });
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'layout-fixture'));
    const state = { pending: gate(), fail: false, count: 1 };
    const fixtures = {
      '/api/user/info': { id: '1', nickname: '模拟用户' },
      '/api/quick-nav/candidates': ['/task-center/goal', '/my-hub/anniversary', '/my-hub/read-record', '/membership', '/my-hub/movie'].map(path => ({ path })),
      '/api/menu/all': [],
      '/api/goals': [{ id: '1', title: '模拟目标', status: 'in_progress', isPinned: 1, targetValue: 10, currentValue: 2 }],
      '/api/anniversaryRecords': [{ id: '1', title: '模拟纪念日', targetDate: '2026-12-01', isPinned: 1 }],
      '/api/read-record/page': { items: [{ id: '1', title: '模拟阅读', status: 'in_progress' }], total: 1 },
      '/api/membership/list': [{ id: '1', name: '模拟会员', isPinned: 1, status: 'active', expiryDate: '2099-01-01' }],
      '/api/movie/page': { items: [{ id: '1', title: '模拟观影', status: 'not_started' }], total: 1 },
    };
    await page.route(`${info.project.use.baseURL}/api/**`, async route => {
      const path = new URL(route.request().url()).pathname;
      if (businessPaths.includes(path)) {
        await state.pending.promise;
        if (state.fail) return route.fulfill({ json: { code: 1, message: '模拟刷新失败' } });
      }
      let data = fixtures[path] ?? dashboardFixture(path) ?? [];
      if (businessPaths.includes(path)) {
        const rows = Array.isArray(data) ? data : data.items;
        const expanded = Array.from({ length: state.count }, (_, index) => ({ ...rows[0], id: String(index + 1), ...(state.count > 1 ? { title: '模拟长标题用于验证换行后的高度和后续卡片位置 ' + index, name: '模拟长名称用于验证换行后的高度 ' + index } : {}) }));
        data = Array.isArray(data) ? expanded : { items: expanded, total: expanded.length };
      }
      return route.fulfill({ json: { code: 0, data } });
    });
    try {
      await page.goto('/#/pages/home/index');
      await expect(page.locator('.business-skeleton')).toHaveCount(8);
      await expect(page.locator('[aria-label="目标首页卡片"] .business-skeleton')).toHaveCount(3);
      const memberSkeleton = page.locator('[aria-label="会员首页卡片"] .business-skeleton');
      await expect(memberSkeleton).toHaveCount(4);
      const memberRowHeight = (await memberSkeleton.first().boundingBox()).height;
      const goalSkeleton = await page.locator('[aria-label="目标首页卡片"] .business-skeleton').first().boundingBox();
      await expect(page.locator('[aria-label="观影首页卡片"] .media-pending .media-cell')).toHaveCount(6);
      await expect(page.locator('[aria-label="阅读首页卡片"] .media-pending .media-cell')).toHaveCount(6);
      await page.locator('[aria-label="目标首页卡片"]').evaluate(el => el.scrollIntoView({ block: 'start' }));
      const before = await geometry(page);
      await page.screenshot({ path: info.outputPath('loading.png'), fullPage: true });
      state.pending.release();
      await expect(page.locator('.business-skeleton, .media-pending .media-cell')).toHaveCount(0);
      await expect(page.locator('.business-card')).toHaveCount(5);
      const firstLoaded = await geometry(page);
      if (width >= 768) expect(firstLoaded).toEqual(before);
      else {
        // 目标按三行、会员按四行占位；单条结果收缩，其余业务按一行占位。
        expect(before['目标首页卡片'].height - firstLoaded['目标首页卡片'].height).toBeCloseTo(goalSkeleton.height * 2, 0);
        expect(before['会员首页卡片'].height - firstLoaded['会员首页卡片'].height).toBeCloseTo(memberRowHeight * 3, 0);
        for (const title of titles.filter(title => !['目标', '会员'].includes(title))) expect(firstLoaded[title + '首页卡片'].height).toBe(before[title + '首页卡片'].height);
      }
      await page.locator('[aria-label="目标首页卡片"]').evaluate(el => el.scrollIntoView({ block: 'start' }));
      await page.screenshot({ path: info.outputPath('single-row.png'), fullPage: true });
      const loaded = await geometry(page);
      state.pending = gate();
      await pullDown(page, '.dashboard-scroll');
      await expect(page.locator('.business-card[aria-busy="true"]')).toHaveCount(5);
      await expect(page.locator('.business-skeleton, .media-pending .media-cell')).toHaveCount(0);
      const refreshing = await geometry(page);
      for (const title of titles) expect(refreshing[title + '首页卡片'].height).toBe(loaded[title + '首页卡片'].height);
      state.fail = true;
      state.pending.release();
      await expect(page.locator('.business-card[aria-busy="true"]')).toHaveCount(0);
      const failed = await geometry(page);
      for (const title of titles) expect(failed[title + '首页卡片'].height).toBe(loaded[title + '首页卡片'].height);
      state.fail = false; state.count = 8;
      await pullDown(page, '.dashboard-scroll');
      await expect(page.locator('.business-row')).toHaveCount(24);
      await expect(page.locator('[aria-label="观影首页卡片"] .media-cell')).toHaveCount(8);
      await expect(page.locator('[aria-label="阅读首页卡片"] .media-cell[role="button"]')).toHaveCount(8);
      const many = await geometry(page);
      expect(many['观影首页卡片'].height).toBe(before['观影首页卡片'].height);
      await page.locator('[aria-label="目标首页卡片"]').evaluate(el => el.scrollIntoView({ block: 'start' }));
      await page.screenshot({ path: info.outputPath('many.png'), fullPage: true });
      for (const title of titles) expect(many[title + '首页卡片'].height).toBeLessThanOrEqual(width >= 1024 ? 280 : width >= 640 || title === '目标' ? 250 : 240);
      state.pending = gate();
      await pullDown(page, '.dashboard-scroll');
      await expect(page.locator('.business-card[aria-busy="true"]')).toHaveCount(5);
      const pendingMany = await geometry(page);
      for (const title of titles) expect(pendingMany[title + '首页卡片'].height).toBe(many[title + '首页卡片'].height);
      state.pending.release();
      await expect(page.locator('.business-card[aria-busy="true"]')).toHaveCount(0);
      state.count = 0;
      await pullDown(page, '.dashboard-scroll');
      await expect(page.locator('.business-card')).toHaveCount(0);
    } finally { state.pending.release(); await page.unrouteAll({ behavior: 'wait' }); }
  });
}

for (const [count, width] of [[1, 390], [5, 390], [5, 320]]) {
  test(`概览占位按启用数量生成且高度一致 ${count} · ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 1100 });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'overview-layout-fixture'));
    const pending = gate();
    const { homeCardFixture } = require('./home-card-fixture');
    const preferences = homeCardFixture().map((item, index) => ({ ...item, isEnabled: Number(index < count) }));
    const tasks = preferences.filter(item => item.isEnabled).map(item => ({ type: item.cardKey.slice(9).toUpperCase(), title: item.title }));
    await page.route(`${info.project.use.baseURL}/api/**`, async route => {
      const path = new URL(route.request().url()).pathname;
      let data = [];
      if (path === '/api/user/info') data = { id: '1', nickname: '模拟用户' };
      if (path === '/api/home/cards') data = preferences;
      if (path === '/api/dashboard/tasks') { await pending.promise; data = tasks; }
      if (path.startsWith('/api/dashboard/card/')) data = { ...tasks.find(item => path.endsWith(item.type)), value: '未完成', totalValue: '5', refreshInterval: 0 };
      return route.fulfill({ json: { code: 0, data } });
    });
    try {
      await page.goto('/#/pages/home/index');
      await expect(page.locator('.placeholder-card')).toHaveCount(count);
      const before = (await page.locator('.overview-grid').boundingBox()).height;
      pending.release();
      await expect(page.locator('.placeholder-card')).toHaveCount(0);
      await expect(page.locator('.overview-card')).toHaveCount(count);
      await expect(page.locator('.stat-value').first()).toHaveText('未完成');
      expect((await page.locator('.overview-grid').boundingBox()).height).toBe(before);
      const clippedTitles = await page.locator('.stat-title-text').evaluateAll(nodes =>
        nodes.filter(node => node.scrollWidth > node.parentElement.clientWidth + 1).map(node => node.textContent));
      expect(clippedTitles).toEqual([]);
    } finally { pending.release(); await page.unrouteAll({ behavior: 'wait' }); }
  });
}

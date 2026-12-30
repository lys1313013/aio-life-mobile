const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { dashboardFixture } = require('./fixtures');
const { scrollPageToBottom } = require('./gestures');
const heldGates = new Set();
// Drop held route handlers before the browser context teardown.
test.afterEach(async ({ page }) => {
  heldGates.forEach(release => release()); heldGates.clear();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.close();
});
async function scrollCommitsToBottom(page) {
  await page.getByRole('button', { name: '最近提交', exact: true }).click();
  // 等待首屏各分区完成，避免触底事件被初始化中的分页保护拒绝。
  await expect(page.locator('.content-skeleton')).toHaveCount(0);
  await scrollPageToBottom(page);
}
function gate() { let release; const promise = new Promise(resolve => { release = resolve; }); heldGates.add(release); return { promise, release }; }
async function fixture(page, hold = {}, commitPageSize = 20) {
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'loading-fixture'));
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url()), path = url.pathname;
    if (hold[path]) await hold[path].promise;
    let data = dashboardFixture(path) ?? [];
    if (path === '/api/timeRecord/queryByDateRange') {
      const date = url.searchParams.get('startDate');
      data = dashboardFixture('/api/timeRecord/query').map(record => ({ ...record, date }));
    }
    if (path === '/api/user/info') data = { id: '1', accountUsername: 'fixture', nickname: '模拟用户', roles: ['admin'] };
    if (path === '/api/userbinds/list') data = [{ platform: 'github', platformUsername: 'fixture' }];
    if (path === '/api/github/recent-commits') {
      expect(url.searchParams.get('pageSize')).toBe(String(commitPageSize)); expect(url.searchParams.has('perPage')).toBe(false);
      data = Array.from({ length: commitPageSize }, (_, n) => ({ id: String((Number(url.searchParams.get('page') || 1) - 1) * commitPageSize + n), repo: 'fixture/mobile', message: '模拟提交 ' + n, date: '2026-10-02', actor: 'fixture' }));
    }
    await route.fulfill({ json: { code: 0, data } });
  });
  await page.route(/\/api\/github\/(?:calendar|repos|repository\/[^?]+)(?:\?|$)/, async route => {
    const url = new URL(route.request().url());
    if (hold[url.pathname]) await hold[url.pathname].promise;
    if (url.pathname === '/api/github/calendar') {
      if (hold.failCalendar) return route.fulfill({ status: 503, json: { message: '模拟贡献服务暂不可用' } });
      return route.fulfill({ json: { code: 0, data: { data: { user: { contributionsCollection: { contributionCalendar: { totalContributions: 1682, weeks: [{ contributionDays: [{ date: '2026-10-02', contributionCount: 3 }] }] } } } } } } });
    }
    const data = url.pathname === '/api/github/repos' ? [{ id: '11', name: '模拟仓库', full_name: 'fixture/mobile', description: '模拟仓库描述', pushed_at: '2026-10-02', stargazers_count: 12, forks_count: 2, html_url: 'https://example.com' }] : [{ login: 'fixture', contributions: 128 }];
    await route.fulfill({ json: { code: 0, data } });
  });
}
for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`GitHub skeleton responsive ${width} ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 }); await page.emulateMedia({ colorScheme: theme });
    const hold = { '/api/github/calendar': gate(), '/api/github/repos': gate(), '/api/github/recent-commits': gate(), '/api/github/repository/contributors': gate() };
    await fixture(page, hold);
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.goto('/#/pages/coding/github');
    await expect(page.locator('.content-skeleton')).toHaveCount(2);
    const repoLoading = page.getByRole('status', { name: '正在加载仓库', exact: true });
    await expect(repoLoading).toBeVisible();
    await expect(page.locator('.metric-card')).toHaveCount(6);
    await expect(page.locator('.skeleton-metrics')).toHaveCount(0);
    await expect(page.locator('.metric-number')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '继续加载' })).toHaveCount(0);
    await expect(page.getByText('加载中…', { exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // Verify actual motion, not merely the presence of an animation class.
    const skeleton = page.locator('.skeleton-content').first();
    expect(await skeleton.evaluate(el => getComputedStyle(el).animationName)).toContain('aio-skeleton-pulse');
    const initialOpacity = await skeleton.evaluate(el => getComputedStyle(el).opacity);
    await expect.poll(() => skeleton.evaluate(el => getComputedStyle(el).opacity)).not.toBe(initialOpacity);
    await page.screenshot({ path: info.outputPath('github-loading.png'), fullPage: true });
    hold['/api/github/repos'].release();
    await expect(page.getByText('模拟仓库', { exact: true })).toBeVisible();
    await expect(repoLoading).toHaveCount(0);
    await expect(page.locator('.skeleton-calendar')).toBeVisible();
    const row = page.locator('.repo-row');
    const statsLoading = row.getByRole('status', { name: '正在加载仓库提交数', exact: true });
    await expect(statsLoading.locator('.loading-spinner')).toBeVisible();
    await expect(statsLoading.locator('.loading-track')).toHaveCount(0);
    await row.evaluate(el => el.scrollIntoView({ block: 'center' }));
    const pending = await stableBox(row);
    await row.screenshot({ path: info.outputPath('github-repo-stats-loading.png') });
    hold['/api/github/repository/contributors'].release();
    await expect(row.getByLabel('我的提交 128', { exact: true })).toBeVisible();
    await expect(statsLoading).toHaveCount(0);
    expect((await stableBox(row)).height).toBeCloseTo(pending.height, 0);
    hold['/api/github/recent-commits'].release(); hold['/api/github/calendar'].release();
    await expect(page.getByText('1682', { exact: true })).toBeVisible();
    await expect(page.locator('.content-skeleton')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
test('GitHub partial failure retries only failed section and keeps content', async ({ page, waitForGetFailure }) => {
  const hold = { failCalendar: true };
  await fixture(page, hold); await page.goto('/#/pages/coding/github');
  await waitForGetFailure(page.getByRole('alert'));
  await expect(page.getByText('模拟仓库', { exact: true })).toBeVisible();
  await expect(page.getByText('模拟提交 0', { exact: true })).toBeAttached();
  await expect(page.locator('.metric-card').filter({ hasText: '过去一年提交' }).locator('.metric-number')).toHaveText('—');
  await expect(page.locator('.metric-card').filter({ hasText: '总 Star 数' }).locator('.metric-number')).toHaveText('12');
  hold.failCalendar = false; hold['/api/github/calendar'] = gate();
  await page.getByRole('button', { name: '重试', exact: true }).click();
  await expect(page.locator('.skeleton-calendar')).toBeVisible();
  await expect(page.getByText('模拟仓库', { exact: true })).toBeVisible();
  hold['/api/github/calendar'].release(); await expect(page.getByText('1682', { exact: true })).toBeVisible();
  const more = gate(); hold['/api/github/recent-commits'] = more;
  await scrollCommitsToBottom(page);
  await expect(page.getByRole('status', { name: '正在加载更多' })).toBeVisible();
  await expect(page.getByText('模拟提交 0', { exact: true })).toHaveCount(1);
  more.release(); await expect(page.getByText('模拟提交 0', { exact: true })).toHaveCount(2);
});
for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`GitHub scroll pagination ${width} ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await fixture(page);
    const requests = [], pending = gate();
    await page.route('**/api/github/recent-commits?**', async route => {
      const number = Number(new URL(route.request().url()).searchParams.get('page'));
      requests.push(number);
      if (number === 2) await pending.promise;
      const data = Array.from({ length: number === 1 ? 20 : 3 }, (_, n) => ({
        id: `${number}-${n}`, repo: 'fixture/mobile',
        message: `第${number}页模拟提交 ${n}：完善移动端分页及加载状态`,
        date: '2026-10-02', actor: 'fixture',
      }));
      await route.fulfill({ json: { code: 0, data } });
    });
    await page.goto('/#/pages/coding/github');
    await expect(page.locator('.content-skeleton')).toHaveCount(0);
    await expect(page.locator('.repo-label')).toHaveCount(20);
    await expect(page.getByRole('button', { name: '继续加载' })).toHaveCount(0);
    expect(requests).toEqual([1]);
    await scrollCommitsToBottom(page);
    await expect(page.getByRole('status', { name: '正在加载更多' })).toBeVisible();
    // More gestures during the pending request must not fetch the same page twice.
    await page.mouse.wheel(0, -300);
    await scrollCommitsToBottom(page);
    await page.screenshot({ path: info.outputPath('github-pagination-loading.png') });
    expect(requests).toEqual([1, 2]);
    pending.release();
    await expect(page.locator('.repo-label')).toHaveCount(23);
    await scrollCommitsToBottom(page);
    await expect(page.getByRole('status', { name: '正在加载更多' })).toHaveCount(0);
    await expect(page.getByText('第2页模拟提交 2：完善移动端分页及加载状态', { exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath('github-pagination-end.png') });
    expect(requests).toEqual([1, 2]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
test('GitHub pagination failure retains commits and retries the failed page', async ({ page }) => {
  await fixture(page);
  const requests = [];
  let fail = true;
  await page.route('**/api/github/recent-commits?**', async route => {
    const number = Number(new URL(route.request().url()).searchParams.get('page'));
    requests.push(number);
    if (number === 2 && fail) return route.fulfill({ json: { code: 1, message: '模拟分页失败' } });
    const data = Array.from({ length: number === 1 ? 20 : 1 }, (_, n) => ({ id: `${number}-${n}`, repo: 'fixture/mobile', message: `分页${number}提交${n}`, date: '2026-10-02', actor: 'fixture' }));
    await route.fulfill({ json: { code: 0, data } });
  });
  await page.goto('/#/pages/coding/github');
  await expect(page.locator('.content-skeleton')).toHaveCount(0);
  await expect(page.locator('.repo-label')).toHaveCount(20);
  await scrollCommitsToBottom(page);
  await expect.poll(() => requests).toEqual([1, 2]);
  await expect(page.getByText('模拟分页失败', { exact: true })).toBeVisible();
  await expect(page.locator('.repo-label')).toHaveCount(20);
  // 失败后继续滚动不能自动重试，必须保留显式重试入口。
  await page.mouse.wheel(0, -300);
  await scrollCommitsToBottom(page);
  await expect(page.getByRole('button', { name: '重试加载', exact: true })).toBeVisible();
  expect(requests).toEqual([1, 2]);
  fail = false;
  await page.getByRole('button', { name: '重试加载', exact: true }).click();
  await expect(page.locator('.repo-label')).toHaveCount(21);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(requests).toEqual([1, 2, 2]);
});
const scenarios = [
  ['records/library?kind=read', '.shelf-cover .skeleton-cover'],
  ['tasks/goals', '.goal-grid .skeleton-tile'],
  ['goods/wardrobe', '.item-photo .goods-image-skeleton'],
  ['profile-settings/settings', '.settings-placeholder'],
  ['profile/index', '.skeleton-profile-avatar'],
  ['time/index', '.timeline[aria-busy="true"]'],
];
// Every request after authentication is held so each route's first-frame loading
// layout is checked independently of endpoint ordering.
for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) test(`page-specific placeholders ${width} ${theme}`, async ({ page }, info) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width, height: 900 }); await page.emulateMedia({ colorScheme: theme });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'loading-fixture'));
  for (const [route, selector] of scenarios) {
    const pending = gate();
    await page.route('**/api/**', async request => {
      const path = new URL(request.request().url()).pathname;
      if (path === '/api/auth/secondary-lock/menus') return request.fulfill({ json: { code: 0, data: [] } });
      if (path === '/api/menu/visuals') return request.fulfill({ json: { code: 0, data: dashboardFixture(path) } });
      if (path === '/api/user/info' && !['profile-settings/settings', 'profile/index'].includes(route)) return request.fulfill({ json: { code: 0, data: { id: '1', nickname: '模拟用户', roles: ['admin'] } } });
      await pending.promise;
      await request.fulfill({ json: { code: 0, data: [] } });
    });
    await page.goto('/#/pages/' + route); await page.reload();
    await expect(page.locator(selector).first()).toBeVisible();
    await expect(page.getByText('加载中…', { exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(route.replace(/[/?=]/g, '-') + '.png'), fullPage: true });
    pending.release();
  }
});


for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`refresh retains metrics through failure and retry ${width} ${theme}`, async ({ page, waitForGetFailure }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const hold = {}; await fixture(page, hold); await page.goto('/#/pages/coding/github');
    await expect(page.getByText('1682', { exact: true })).toBeVisible();
    await expect(page.getByText('模拟仓库', { exact: true })).toBeVisible();
    hold['/api/github/calendar'] = gate(); hold['/api/github/repos'] = gate(); hold['/api/github/recent-commits'] = gate();
    await require('./gestures').pullDown(page, '.mobile-page-scroll');
    await expect(page.getByRole('status', { name: '正在更新内容', includeHidden: true })).toHaveCount(3);
    await expect(page.getByText('1682', { exact: true })).toBeVisible();
    await expect(page.getByText('模拟仓库', { exact: true })).toBeVisible();
    await expect(page.locator('.content-skeleton')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('github-refresh.png') });
    hold['/api/github/calendar'].release(); hold['/api/github/repos'].release(); hold['/api/github/recent-commits'].release();
    await expect(page.getByRole('status', { name: '正在更新内容', includeHidden: true })).toHaveCount(0);
    hold.failCalendar = true;
    await require('./gestures').pullDown(page, '.mobile-page-scroll');
    await waitForGetFailure(page.getByRole('alert'));
    await expect(page.getByText('1682', { exact: true })).toBeVisible();
    await expect(page.locator('.uni-scroll-view-refresher').last()).toHaveCSS('height', '0px');
    hold.failCalendar = false; hold['/api/github/calendar'] = gate();
    await page.getByRole('alert').getByRole('button', { name: '重试', exact: true }).click();
    await expect(page.getByRole('status', { name: '正在更新内容', includeHidden: true })).toHaveCount(1);
    await expect(page.getByText('1682', { exact: true })).toBeVisible();
    hold['/api/github/calendar'].release();
    await expect(page.getByRole('status', { name: '正在更新内容', includeHidden: true })).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    hold['/api/github/calendar'] = gate(); await page.reload();
    await expect(page.locator('.skeleton-calendar')).toBeVisible();
    expect(await page.locator('.skeleton-content').first().evaluate(el => getComputedStyle(el).animationName)).toBe('none');
    hold['/api/github/calendar'].release();
  });
}

test('a failed GitHub section can retry while another section is still pending', async ({ page, waitForGetFailure }) => {
  const hold = { failCalendar: true, '/api/github/repos': gate() }; await fixture(page, hold);
  await page.goto('/#/pages/coding/github'); await waitForGetFailure(page.getByRole('alert'));
  hold.failCalendar = false; hold['/api/github/calendar'] = gate();
  await page.getByRole('button', { name: '重试', exact: true }).click();
  await expect(page.locator('.skeleton-calendar')).toBeVisible();
  hold['/api/github/repos'].release(); await expect(page.getByText('模拟仓库', { exact: true })).toBeVisible();
  await expect(page.locator('.skeleton-calendar')).toBeVisible();
  hold['/api/github/calendar'].release(); await expect(page.getByText('1682', { exact: true })).toBeVisible();
});

test('all asynchronous business pages expose loading placeholders', async ({ context }, info) => {
  test.setTimeout(120000);
  await context.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'loading-fixture'));
  const routes = ['home/index', 'life/index', 'time/dashboard', 'time/edit', 'profile-settings/bindings', 'profile-settings/preferences?section=menus', 'profile-settings/security', 'profile-settings/notifications', 'categories/index', 'admin/index', 'admin/directory', 'admin/index?kind=dict-data', 'admin/index?kind=dict-types', 'finance/index', 'finance/cards', 'finance/income', 'finance/expense', 'finance/import', 'goods/devices', 'member/index', 'mcp/index', 'messages/index', 'coding/csdn', 'coding/leetcode', 'tasks/todo', 'records/notes', 'records/feedback', 'records/anniversary', 'records/milestones', 'records/honor', 'records/activity', 'records/exercise', 'records/categories?dictType=exercise_type', 'records/video', 'records/weread', 'relationship/index', 'personality/mbti', 'personality/cbti', 'vault/index'];
  const loadingSelectors = {
    'home/index': '.home-list-skeleton',
    'time/edit': '[role="status"][aria-label="正在加载时迹详情"]',
    'profile-settings/bindings': '[role="status"][aria-label="正在加载账号绑定"] .placeholder-logo',
    'profile-settings/preferences?section=menus': '.menu-skeleton-track',
    'categories/index': '.category-loading',
    'admin/index': '.user-card-loading',
    'admin/directory': '[role="status"][aria-label="正在加载管理入口"] .placeholder',
    'admin/index?kind=dict-data': '[role="status"][aria-label="正在加载字典数据"] .dict-skeleton-row',
    'admin/index?kind=dict-types': '[role="status"][aria-label="正在加载字典类型"] .dict-skeleton-row',
    'finance/index': '.finance-overview-loading [role="status"].summary-skeleton',
    'finance/cards': '.card-loading',
    'finance/import': '.source-section [role="status"][aria-label="正在加载默认类型"]',
    'member/index': '.member-grid .skeleton-title',
    'mcp/index': '.tool-skeleton',
    'messages/index': '.conversation-skeleton',
    'tasks/todo': '[role="status"][aria-label="正在加载待办清单"]',
    'records/notes': '[role="status"][aria-label="正在加载闪念"]',
    'records/honor': '[role="status"][aria-label="正在加载荣誉"] .honor-skeleton',
    'records/exercise': '[role="status"][aria-label="正在加载运动记录"] .preview-card',
    'records/categories?dictType=exercise_type': '[role="status"][aria-label="正在加载分类"] .skeleton-title',
    'records/video': '.video-skeleton-line',
    'records/weread': '[role="status"][aria-label="正在加载微信读书"]',
    'relationship/index': '[role="status"][aria-label="正在加载关系图谱"]',
    'vault/index': '.vault-skeleton-title',
  };
  for (const route of routes) {
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 900 });
    await page.emulateMedia({ colorScheme: 'dark' });
    const pending = gate();
    await page.route('**/api/**', async request => {
      const path = new URL(request.request().url()).pathname;
      if (path === '/api/user/info') return request.fulfill({ json: { code: 0, data: { id: '1', nickname: '模拟用户', roles: ['admin'] } } });
      if (route === 'home/index' && path === '/api/home/cards') return request.fulfill({ json: { code: 0, data: dashboardFixture(path) } });
      if (path === '/api/menu/visuals') return request.fulfill({ json: { code: 0, data: dashboardFixture(path) } });
      if (path === '/api/auth/secondary-lock/menus') return request.fulfill({ json: { code: 0, data: [] } });
      if (path === '/api/thought/query') {
        await pending.promise;
        return request.fulfill({ json: { code: 0, message: null, data: { items: [], total: 0 } } });
      }
      await pending.promise; await request.fulfill({ json: { code: 0, data: [] } });
    });
    try {
      await page.goto('/#/pages/' + route);
      const loadingSelector = loadingSelectors[route] ?? '.content-skeleton';
      await expect(page.locator(loadingSelector).first(), route).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route).toBe(true);
      await page.screenshot({ path: info.outputPath(route.replace(/[/?=]/g, '-') + '.png') });
    } finally { pending.release(); await page.unrouteAll({ behavior: 'ignoreErrors' }); await page.close(); }
  }
});

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`time refresh keeps content stationary ${width} ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const started = new Date(); started.setHours(10, 0, 0, 0);
    await page.clock.setFixedTime(started);
    const firstLoad = gate();
    const hold = { '/api/timeRecord/queryByDateRange': firstLoad };
    // 首页提交摘要每页 10 条，独立 GitHub 页面每页 20 条。
    await fixture(page, hold, 10);
    await page.goto('/#/pages/time/index');
    await expect(page.getByRole('status', { name: '正在加载时迹', exact: true })).toBeVisible();
    const initial = await page.locator('.timeline').boundingBox();
    firstLoad.release();
    await expect(page.locator('.timeline-event')).toHaveCount(2);
    expect(await page.locator('.timeline').boundingBox()).toEqual(initial);

    let refreshRound = 0;
    for (const view of ['时间轴视图', '卡片视图']) {
      await page.getByRole('button', { name: view, exact: true }).click();
      const panel = page.locator('.time-main-panel');
      const before = await panel.boundingBox();
      await page.locator('uni-tabbar').getByText('首页', { exact: true }).click();
      // 首页按需加载；等页面及其时迹查询完成，再建立下一次返回刷新的 gate。
      // 点击结束不代表首页已挂载，立即返回会让两次 tab 导航生命周期交错。
      await expect(page.locator('.dashboard-page')).toBeVisible();
      await expect(page.locator('.dashboard-page .time-date-active .time-record-content')).toHaveCount(2);
      const pending = gate();
      hold['/api/timeRecord/queryByDateRange'] = pending;
      try {
        // 自动刷新只在缓存过期后执行；普通切换 tab 会保留当前数据。
        await page.clock.setFixedTime(new Date(started.getTime() + ++refreshRound * 61 * 60 * 1000));
        await page.locator('uni-tabbar').getByText('时迹', { exact: true }).click();
        await expect(page).toHaveURL(/#\/pages\/time\/index$/);
        await expect(panel).toHaveAttribute('aria-busy', 'true');
        await expect(page.getByRole('status', { name: '正在更新时迹', exact: true })).toHaveCount(0);
        expect(await panel.boundingBox()).toEqual(before);
        await expect(page.locator(view === '时间轴视图' ? '.timeline-event' : '.record-card')).toHaveCount(2);
        await page.screenshot({ path: info.outputPath(view === '时间轴视图' ? 'timeline-refresh.png' : 'cards-refresh.png') });
      } finally {
        pending.release();
      }
      await expect(page.getByRole('status', { name: '正在更新时迹', exact: true })).toHaveCount(0);
      expect(await panel.boundingBox()).toEqual(before);
    }
  });
}

for (const width of [390, 768, 1440]) test(`time loading preserves real day week month and card layout ${width}`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ colorScheme: width === 768 ? 'light' : 'dark' });
  const pending = gate();
  await fixture(page, { '/api/timeRecord/query': pending, '/api/timeRecord/queryByDateRange': pending });
  await page.goto('/#/pages/time/index');
  await expect(page.locator('.timeline[aria-busy="true"]')).toBeVisible();
  await expect(page.locator('.timeline-column')).toHaveCount(7);
  await page.getByRole('button', { name: '日视图', exact: true }).click();
  await expect(page.locator('.timeline-column')).toHaveCount(1);
  await expect(page.locator('.column-heading')).toBeDisabled();
  await expect(page.locator('.skeleton-timeline-row')).toHaveCount(0);
  const initial = await page.locator('.timeline').boundingBox();
  await page.getByRole('button', { name: '周视图', exact: true }).click();
  await expect(page.locator('.timeline-column')).toHaveCount(7);
  await page.getByRole('button', { name: '月视图', exact: true }).click();
  expect(await page.locator('.timeline-column').count()).toBeGreaterThanOrEqual(28);
  expect((await page.locator('.timeline').boundingBox()).height).toBe(initial.height);
  await page.screenshot({ path: info.outputPath('time-month-loading.png') });
  await page.getByRole('button', { name: '卡片视图', exact: true }).click();
  await expect(page.locator('.record-card-cell')).toHaveCount(6);
  await expect(page.locator('.timeline')).toHaveCount(0);
  await page.getByRole('button', { name: '时间轴视图', exact: true }).click();
  pending.release();
  await expect(page.getByRole('status', { name: '正在加载时迹', exact: true })).toHaveCount(0);
  expect((await page.locator('.timeline').boundingBox()).height).toBe(initial.height);
  await page.getByRole('button', { name: '日视图', exact: true }).click();
  await expect(page.locator('.timeline-event')).toHaveCount(2);
  await page.getByRole('button', { name: '卡片视图', exact: true }).click();
  await expect(page.locator('.record-card')).toHaveCount(2);
  await expect(page.locator('.record-card .content-skeleton')).toHaveCount(0);
});

for (const width of [390, 768, 1440]) test(`loading matches page grids and cover proportions ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'loading-fixture'));
  const pending = gate();
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/secondary-lock/menus') return route.fulfill({ json: { code: 0, data: [] } });
    if (path === '/api/menu/visuals') return route.fulfill({ json: { code: 0, data: dashboardFixture(path) } });
    if (path !== '/api/user/info') await pending.promise;
    await route.fulfill({ json: { code: 0, data: { id: '1', nickname: '模拟用户' } } });
  });
  const entries = [
    ['records/library?kind=read', '.shelf-book', '.shelf-cover', ({ 390: 3, 768: 8, 1440: 10 })[width], 4 / 3],
    ['records/video', '.video-page-active .video-card', '.video-page-active .video-poster', width < 600 ? 2 : width < 1000 ? 3 : 4, 0.625],
    ['tasks/goals', '.goal-grid .record-card', null, width < 600 ? 2 : width < 960 ? 3 : 4],
    ['goods/devices', '.goods-card', '.goods-media', width < 700 ? 2 : width < 1000 ? 3 : 4],
  ];
  for (const [route, card, cover, columns, ratio] of entries) {
    await page.goto('/#/pages/' + route); await page.reload();
    await expect(page.locator(card).first()).toBeVisible();
    await expect.poll(() => page.locator(card).evaluateAll(els => {
      const tops = els.map(el => el.getBoundingClientRect().top);
      return tops.filter(top => Math.abs(top - tops[0]) < 1).length;
    }), { message: route + ' 骨架首行列数' }).toBe(columns);
    if (cover) {
      const b = await page.locator(cover).first().boundingBox();
      expect(b.height).toBeGreaterThan(0);
      if (ratio) expect(b.height / b.width).toBeCloseTo(ratio, 1);
    }
  }
  pending.release();
});

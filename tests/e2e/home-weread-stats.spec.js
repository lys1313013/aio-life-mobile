const path = require('node:path');
const fs = require('node:fs');
const { test, expect } = require('./support/test');
const { deviceStatistics } = require('./support/device-statistics');
const { waitForMotion } = require('./support/motion');

function weekFixture(overrides = {}) {
  const labels = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const seconds = [2100, 1800, 0, 900, 1200, 600, 2400];
  return {
    connected: true,
    granularity: 'week',
    periodStart: '2026-11-02',
    periodEnd: '2026-11-08',
    elapsedDays: 5,
    buckets: labels.map((label, index) => ({
      key: '2026-11-0' + (index + 2),
      label,
      seconds: seconds[index],
    })),
    totalSeconds: seconds.reduce((sum, value) => sum + value, 0),
    dailyAverageSeconds: 1800,
    previousPeriodStart: '2026-10-26',
    previousPeriodEnd: '2026-10-30',
    previousTotalSeconds: 7200,
    refreshInterval: 600,
    ...overrides,
  };
}

function monthFixture() {
  const buckets = Array.from({ length: 30 }, (_, index) => ({
    key: '2026-11-' + String(index + 1).padStart(2, '0'),
    label: String(index + 1),
    seconds: index % 3 === 0 ? 1200 : 0,
  }));
  return weekFixture({
    granularity: 'month',
    periodStart: '2026-11-01',
    periodEnd: '2026-11-30',
    elapsedDays: 6,
    buckets,
    totalSeconds: 12000,
    dailyAverageSeconds: 2000,
  });
}

function yearFixture() {
  const buckets = Array.from({ length: 12 }, (_, index) => ({ key: '2026-' + String(index + 1).padStart(2, '0'), label: (index + 1) + '月', seconds: index < 3 ? 3600 : 0 }));
  return weekFixture({ granularity: 'year', buckets, totalSeconds: 10800, dailyAverageSeconds: 60 });
}

function handlers(state) {
  const data = {
    '/api/home/cards': [{ cardKey: 'section.weread-stats', title: '阅读统计', icon: 'lucide:book-open', iconColor: '#3FB27F', group: 'section', isEnabled: 1, sortOrder: 0 }],
    '/api/user/info': { id: '1', nickname: '模拟用户' },
    '/api/menu/visuals': { menus: [], cards: { 'section.weread-stats': { menuId: 'weread-menu', icon: 'lucide:book-open', iconColor: '#3FB27F' } } },
    '/api/auth/secondary-lock/menus': [],
    '/api/menu/all': [],
    '/api/quick-nav/candidates': [],
    '/api/quick-nav/my': [],
    '/api/thought/dashboard': [],
    '/api/taskDetails/watched': [],
    '/api/dashboard/tasks': [],
  };
  return {
    ...Object.fromEntries(Object.entries(data).map(([path, value]) => ['GET ' + path, { json: { code: 0, message: null, data: value } }])),
    'GET /api/home/sections/weread-stats': async request => {
      state.calls.push(new URL(request.url()).search);
      const granularity = new URL(request.url()).searchParams.get('granularity');
      if (granularity === 'month' && state.monthGate) await state.monthGate;
      if (state.delay) await new Promise(resolve => setTimeout(resolve, state.delay));
      if (state.fail) return { json: { code: 1, message: '模拟阅读统计失败' } };
      const result = granularity === 'year' ? yearFixture() : granularity === 'month' ? monthFixture() : weekFixture({ connected: state.connected });
      if (state.empty) { result.buckets = result.buckets.map(bucket => ({ ...bucket, seconds: 0 })); result.totalSeconds = 0; result.dailyAverageSeconds = 0; }
      return { json: { code: 0, message: null, data: result } };
    },
  };
}

async function setup(page, apiMock, { delay = 0, fail = false } = {}) {
  const state = { delay, fail, connected: true, calls: [] };
  apiMock(handlers(state));
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'stats-fixture'));
  return { state, calls: () => state.calls, recover: () => { state.fail = false; }, setConnected: value => { state.connected = value; } };
}

function card(page) {
  return page.locator('[data-card-key="section.weread-stats"]');
}

test('从首页进入设备列表复用菜单锁缓存，不闪重试按钮，返回保留滚动位置', async ({ page, apiMock }) => {
  const ok = data => ({ json: { code: 0, message: null, data } });
  const sections = ['weread', 'weread-stats', 'goal', 'device'];
  const titles = ['微信读书', '阅读统计', '目标', '我的设备'];
  const device = { id: '9223372036854775807', name: '模拟设备', type: '2', purchasePrice: 100, status: '1' };
  let lockReads = 0;
  let treeReads = 0;
  await page.setViewportSize({ width: 390, height: 540 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'home-device-return-fixture'));
  apiMock({
    ...handlers({ calls: [], connected: true }),
    'GET /api/auth/secondary-lock/menus': () => { lockReads++; return ok([]); },
    'GET /api/menu/all': () => { treeReads++; return ok([]); },
    'GET /api/home/cards': ok(sections.map((key, index) => ({
      cardKey: 'section.' + key, title: titles[index], group: 'section', isEnabled: 1, sortOrder: index,
    }))),
    'GET /api/menu/visuals': ok({ menus: [], cards: {
      'section.weread': { menuId: 'weread-menu' },
      'section.weread-stats': { menuId: 'weread-menu' },
    } }),
    'GET /api/quick-nav/candidates': ok([{ path: '/my-hub/device' }, { path: '/task-center/goal' }]),
    'GET /api/weread/recent': ok({ connected: true, books: [], nextCursor: null }),
    'GET /api/goals': ok([{ id: '3', title: '模拟置顶目标', type: 1, status: 'in_progress', isPinned: 1, targetValue: 12, currentValue: 3 }]),
    'GET /api/home/sections/device': ok({ items: [{ id: device.id, name: device.name, fileId: null, usageDays: 10, dailyCost: 10 }], refreshInterval: 600 }),
    'GET /api/device/query': ok({ items: [device], total: 1 }),
    'GET /api/device/statistics': ok(deviceStatistics([device])),
    'GET /api/userDictType/getByDictType': ok({ dictDetailList: [{ id: '2', dictLabel: '电脑' }] }),
    'GET /api/sysDictType/getByDictType': ok({ dictDetailList: [{ value: '1', label: '使用中' }] }),
  });
  await page.goto('/#/pages/home/index');
  const deviceTitle = page.getByRole('button', { name: '查看我的设备', exact: true });
  const summary = page.locator('[aria-label="我的设备首页卡片"]');
  const reading = page.locator('[aria-label="微信读书首页卡片"]');
  const goals = page.locator('[aria-label="目标首页卡片"]');
  await expect(card(page)).toContainText('日均 30 分钟');
  await expect(reading).toHaveAttribute('aria-busy', 'false');
  await expect(goals).toContainText('模拟置顶目标');
  await expect(summary).toContainText(device.name);
  const scroll = page.locator('.dashboard-scroll .uni-scroll-view-scrollbar-hidden').first();
  const scrollTop = () => scroll.evaluate(element => element.scrollTop);
  await deviceTitle.scrollIntoViewIfNeeded();
  await expect.poll(scrollTop).toBeGreaterThan(0);
  const previousScrollTop = await scrollTop();
  const previousTitleTop = (await deviceTitle.boundingBox()).y;
  // 挂载后的断言会错过已经移除的按钮，记录所有新插入的重试按钮。
  await page.evaluate(() => {
    const retry = '[aria-label="重新加载菜单"]';
    window.menuRetryAppeared = false;
    new MutationObserver(records => {
      for (const { addedNodes } of records) {
        for (const node of addedNodes) {
          if (node instanceof Element && (node.matches(retry) || node.querySelector(retry))) window.menuRetryAppeared = true;
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  for (let visit = 0; visit < 2; visit++) {
    await deviceTitle.click();
    await expect(page).toHaveURL(/\/pages\/goods\/devices$/);
    await expect(page.getByRole('button', { name: '编辑设备', exact: true })).toBeVisible();
    expect(await page.evaluate(() => window.menuRetryAppeared)).toBe(false);
    await page.getByRole('button', { name: '返回', exact: true }).click();
    await expect(page).toHaveURL(/\/pages\/home\/index$/);
    await waitForMotion(page);
    await expect(deviceTitle).toBeInViewport();
    await expect.poll(async () => Math.abs(await scrollTop() - previousScrollTop)).toBeLessThanOrEqual(1);
    expect(Math.abs((await deviceTitle.boundingBox()).y - previousTitleTop)).toBeLessThanOrEqual(1);
  }
  expect(lockReads).toBe(1);
  expect(treeReads).toBe(0);
});

for (const width of [390, 820, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`阅读统计卡片加载、切换与高度稳定 ${width} ${theme}`, async ({ page, apiMock }, info) => {
      await page.setViewportSize({ width, height: 1000 });
      // 用相反的系统配色检查应用主题，避免系统深色掩盖默认的禁用背景。
      await page.emulateMedia({ colorScheme: theme === 'dark' ? 'light' : 'dark' });
      await page.addInitScript(mode => localStorage.setItem('aio-life-mobile.theme.v1', mode), theme);
      const fixture = await setup(page, apiMock, { delay: 600 });
      await page.goto('/#/pages/home/index');
      const target = card(page);
      await expect(target).toBeVisible();
      await expect(page.locator('html')).toHaveCSS('color-scheme', theme);
      const cardBody = target.locator('.dashboard-section');
      const loadingBox = await cardBody.boundingBox();
      await page.screenshot({ path: info.outputPath('stats-loading.png'), fullPage: true });

      await expect(target).toContainText('本周');
      await expect(target).toContainText('2 小时 30 分');
      await expect(target).toContainText('日均 30 分钟');
      await expect(target).toContainText('比上周');
      await expect(target).toContainText('+25%');
      await expect(target.locator('.weread-stats-label')).toHaveText(['一', '二', '三', '四', '五', '六', '日']);
      await expect(target.locator('.weread-stats-bar-hit').nth(2).locator('.weread-stats-bar')).toHaveCount(0);
      await target.locator('.weread-stats-bar-hit').nth(2).click();
      await expect(target).toContainText('未阅读');
      await expect(target.locator('.weread-stats-bar-hit')).toHaveCount(7);
      await page.screenshot({ path: info.outputPath('stats-week.png'), fullPage: true });
      const loadedBox = await cardBody.boundingBox();
      expect(Math.abs(loadingBox.height - loadedBox.height)).toBeLessThanOrEqual(6);
      expect(loadedBox.height).toBeLessThanOrEqual(width >= 1024 ? 280 : width >= 640 ? 250 : 240);

      await target.getByRole('button', { name: '按周统计' }).click();
      await expect(target.locator('.weread-stats-bar-hit')).toHaveCount(7);
      await target.locator('.weread-stats-bar-hit').nth(1).click();
      await expect(target).toContainText('11月3日');
      await page.screenshot({ path: info.outputPath('stats-light.png'), fullPage: true });

      const modes = target.getByRole('group', { name: '阅读统计粒度' });
      const month = modes.getByRole('button', { name: '按月统计' });
      const updating = target.getByRole('status', { name: '正在更新阅读统计' });
      let releaseMonth;
      fixture.state.monthGate = new Promise(resolve => { releaseMonth = resolve; });
      try {
        const trackColor = await modes.evaluate(el => getComputedStyle(el).backgroundColor);
        await month.click();
        await expect(month).toHaveAttribute('aria-pressed', 'true');
        for (const button of await modes.getByRole('button').all()) {
          await expect(button).toBeDisabled();
          await expect(button).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        }
        await expect(modes).toHaveCSS('background-color', trackColor);
        await expect(target.locator('.weread-stats-chart').getByRole('status', { name: '正在更新阅读统计' })).toBeVisible();
        await expect(target).toContainText('本周');
        await expect(target.locator('.weread-stats-bar-hit')).toHaveCount(7);
        expect((await cardBody.boundingBox()).height).toBe(loadedBox.height);
        await target.screenshot({ path: info.outputPath('stats-month-loading.png') });
      } finally {
        releaseMonth();
      }
      await expect(target).toContainText('本月');
      await expect(updating).toHaveCount(0);
      await expect(month).toBeEnabled();
      await expect(target.locator('.weread-stats-bar-hit')).toHaveCount(30);
      expect(fixture.calls().some(call => call.includes('granularity=month'))).toBe(true);
      await expect(target).toContainText('比上月');
      await page.screenshot({ path: info.outputPath('stats-month.png'), fullPage: true });
      await target.getByRole('button', { name: '按年统计' }).click();
      await expect(target).toContainText('比上年');
      await expect(target.locator('.weread-stats-label')).toHaveText(Array.from({ length: 12 }, (_, i) => String(i + 1)));
      await expect(target.locator('.weread-stats-bar')).toHaveCount(3);
      await page.screenshot({ path: info.outputPath('stats-year.png'), fullPage: true });
      fixture.state.empty = true;
      await target.getByRole('button', { name: '按周统计' }).click();
      await expect(target).toContainText('本周还没有阅读记录');
      await expect(target.locator('.weread-stats-bar')).toHaveCount(0);
      await expect(target.locator('.weread-stats-bar-hit')).toHaveCount(7);
      await page.screenshot({ path: info.outputPath('stats-empty.png'), fullPage: true });
      expect(Math.abs((await cardBody.boundingBox()).height - loadedBox.height)).toBeLessThanOrEqual(6);

      const folder = path.resolve('artifacts/home-weread-stats');
      fs.mkdirSync(folder, { recursive: true });
      await page.screenshot({ path: path.join(folder, `stats-${width}-${theme}.png`), fullPage: true });
      expect(await target.evaluate(el => el.scrollWidth > el.clientWidth + 1)).toBe(false);
    });
  }
}

test('阅读统计首次有数据和切换粒度时柱子依次入场', async ({ page, apiMock }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const fixture = await setup(page, apiMock);
  fixture.state.empty = true;
  await page.goto('/#/pages/home/index');
  const target = card(page);
  await expect(target).toContainText('本周还没有阅读记录');
  const pausedMotion = await page.addStyleTag({ content: '.weread-stats-bar-animated { animation-play-state: paused !important; }' });

  fixture.state.empty = false;
  const refresh = target.getByRole('button', { name: '刷新阅读统计' });
  await refresh.click();
  const animated = target.locator('.weread-stats-bar-animated');
  await expect(animated).toHaveCount(6);
  await expect(animated.nth(0)).toHaveCSS('animation-duration', '0.32s');
  await expect(animated.nth(0)).toHaveCSS('animation-delay', '0s');
  await expect(animated.nth(1)).toHaveCSS('animation-delay', '0.044s');
  await expect(animated.nth(2)).toHaveCSS('animation-delay', '0.088s');

  const weekDate = target.getByRole('button', { name: '11月7日，10 分钟', exact: true });
  const weekBar = await weekDate.elementHandle();
  const growingBar = weekDate.locator('.weread-stats-bar');
  await expect(growingBar).toHaveCSS('animation-play-state', 'paused');
  const halfwayHeight = await growingBar.evaluate(element => {
    const [animation] = element.getAnimations();
    const { delay, duration } = animation.effect.getTiming();
    animation.currentTime = delay + duration / 2;
    return element.getBoundingClientRect().height;
  });
  expect(halfwayHeight).toBeGreaterThan(0);
  expect(halfwayHeight).toBeLessThan(await growingBar.evaluate(element => element.offsetHeight));
  const refreshed = page.waitForResponse(response => new URL(response.url()).pathname === '/api/home/sections/weread-stats');
  await refresh.click();
  await refreshed;
  await expect(refresh).toBeEnabled();
  expect(await growingBar.evaluate(element => element.getBoundingClientRect().height)).toBeCloseTo(halfwayHeight);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(growingBar).toHaveCSS('animation-name', 'none');
  await pausedMotion.evaluate(style => style.remove());
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  const lastDateName = '11月28日，20 分钟';
  const lastBarHeights = await target.evaluateHandle((card, name) => {
    const heights = [];
    for (const type of ['animationstart', 'animationend']) {
      const measure = event => {
        const bar = event.target;
        if (!bar.classList.contains('weread-stats-bar') || bar.parentElement.getAttribute('aria-label') !== name) return;
        heights.push(bar.getBoundingClientRect().height);
        card.removeEventListener(type, measure);
      };
      card.addEventListener(type, measure);
    }
    return heights;
  }, lastDateName);
  await target.getByRole('button', { name: '按月统计' }).click();
  await expect(target).toContainText('本月');
  await expect(target.locator('.weread-stats-bar-hit')).toHaveCount(30);
  await expect(animated).toHaveCount(10);
  expect(await weekBar.evaluate(node => node.isConnected)).toBe(false);
  const sharedDate = target.getByRole('button', { name: '11月7日，20 分钟', exact: true });
  const lastDate = target.getByRole('button', { name: lastDateName, exact: true });
  await expect(sharedDate.locator('.weread-stats-bar')).toHaveCSS('animation-delay', '0.049s');
  await expect(lastDate.locator('.weread-stats-bar')).toHaveCSS('animation-delay', '0.22s');
  await expect(target.getByRole('button', { name: '11月8日，未阅读', exact: true }).locator('.weread-stats-bar')).toHaveCount(0);
  await expect.poll(() => lastBarHeights.jsonValue()).toHaveLength(2);
  const [startHeight, endHeight] = await lastBarHeights.jsonValue();
  expect(startHeight).toBeLessThan(endHeight);

  await target.getByRole('button', { name: '按年统计' }).click();
  await expect(target).toContainText('本年');
  await expect(animated).toHaveCount(3);
});

test('阅读统计失败可局部重试且未连接时隐藏', async ({ page, apiMock }) => {
  const fixture = await setup(page, apiMock, { fail: true });
  await page.goto('/#/pages/home/index');
  const target = card(page);
  await expect(target).toContainText('模拟阅读统计失败');
  fixture.recover();
  await target.getByRole('button', { name: '刷新阅读统计' }).click();
  await expect(target).toContainText('本周');
  const hidden = await setup(page, apiMock, { fail: false });
  hidden.setConnected(false);
  await page.reload();
  await expect.poll(() => hidden.calls().length).toBeGreaterThan(0);
  // 排序容器保留控制器以便连接状态恢复；断开时不占布局，也不渲染卡片。
  await expect(card(page)).toBeHidden();
  await expect(card(page).locator('.weread-stats-card')).toHaveCount(0);
});

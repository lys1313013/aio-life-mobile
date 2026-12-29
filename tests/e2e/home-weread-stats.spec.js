const path = require('node:path');
const fs = require('node:fs');
const { test, expect } = require('./support/test');
const { deviceStatistics } = require('./support/device-statistics');
const { stableBox } = require('./support/geometry');
const { waitForMotion, expectBarTimings, expectSequentialBars } = require('./support/motion');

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
  const minutes = [40, 1, 20, 24, 15, 28, 17, 22, 13, 20];
  const buckets = Array.from({ length: 30 }, (_, index) => ({
    key: '2026-11-' + String(index + 1).padStart(2, '0'),
    label: String(index + 1),
    seconds: index % 3 === 0 ? minutes[index / 3] * 60 : 0,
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
    '/api/tasks/watched': [],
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
  const sections = ['weread', 'weread-stats', 'thoughts', 'goal', 'device'];
  const titles = ['微信读书', '阅读统计', '闪念', '目标', '设备'];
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
    'GET /api/thought/dashboard': ok(Array.from({ length: 4 }, (_, index) => ({
      id: String(index + 1), content: '滚动位置对照 ' + index, createTime: '2026-11-01 10:00:00',
    }))),
    'GET /api/goals': ok([{ id: '3', title: '模拟置顶目标', type: 1, status: 'in_progress', isPinned: 1, targetValue: 12, currentValue: 3 }]),
    'GET /api/home/sections/device': ok({ items: [{ id: device.id, name: device.name, fileId: null, usageDays: 10, dailyCost: 10 }], refreshInterval: 600 }),
    'GET /api/device/query': ok({ items: [device], total: 1 }),
    'GET /api/device/statistics': ok(deviceStatistics([device])),
    'GET /api/userDictType/getByDictType': ok({ dictDetailList: [{ id: '2', dictLabel: '电脑' }] }),
    'GET /api/sysDictType/getByDictType': ok({ dictDetailList: [{ value: '1', label: '使用中' }] }),
  });
  await page.goto('/#/pages/home/index');
  const deviceTitle = page.getByRole('button', { name: '查看设备', exact: true });
  const summary = page.locator('[aria-label="设备首页卡片"]');
  const reading = page.locator('[aria-label="微信读书首页卡片"]');
  const goals = page.locator('[aria-label="目标首页卡片"]');
  await expect(reading.locator('.day-label')).toHaveCount(7);
  await expect(card(page)).toHaveCount(0);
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

function mergedHandlers(state) {
  const ok = data => ({ json: { code: 0, message: null, data } });
  const cards = ['weread', 'weread-stats', 'thoughts'].map((key, index) => ({
    cardKey: 'section.' + key, title: ['微信读书', '阅读统计', '闪念'][index], group: 'section', isEnabled: 1, sortOrder: index,
  }));
  const visual = { menuId: 'weread-menu', icon: 'svg:weread', iconColor: '#4489ce' };
  return {
    ...handlers(state),
    'GET /api/home/cards': ok(cards),
    'GET /api/menu/visuals': ok({ menus: [], cards: { 'section.weread': visual, 'section.weread-stats': visual } }),
    'GET /api/weread/recent': async request => {
      const cursor = new URL(request.url()).searchParams.get('cursor');
      state.cursors.push(cursor);
      await state.gate;
      const start = cursor ? 6 : 0;
      return ok({ connected: true, books: state.books.slice(start, start + 6), nextCursor: !cursor && state.books.length > 6 ? 'next' : null });
    },
  };
}

for (const theme of ['light', 'dark']) {
  test(`微信读书书单返回后逐张显示封面，慢图不露空框 ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width: 440, height: 956 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'no-preference' });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'cover-fixture'));
    const books = ['远山', '潮汐', '来信'].map((title, i) => ({
      bookId: String(i + 1), title, cover: '/shelf-' + i + '.svg', progress: null, readUpdateTime: '1791163200',
    }));
    let releaseBooks, releaseCover;
    const gate = new Promise(resolve => { releaseBooks = resolve; });
    let pendingCover = new Promise(resolve => { releaseCover = resolve; });
    const state = { calls: [], cursors: [], connected: true, books, gate };
    apiMock(mergedHandlers(state));
    await page.route('**/shelf-*.svg', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === books[0].cover) await pendingCover;
      if (path === books[2].cover) return route.fulfill({ status: 404 });
      const color = path === '/shelf-new.svg' ? '#ba6347' : path === books[0].cover ? '#688d77' : '#365370';
      return route.fulfill({ contentType: 'image/svg+xml', body:
        `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="144"><rect width="96" height="144" fill="${color}"/></svg>` });
    });
    const shelf = page.getByLabel('微信读书首页卡片', { exact: true });
    const next = page.locator('[data-card-key="section.thoughts"]');
    const cover = shelf.locator('.book-cover').first();
    const geometry = async () => [await stableBox(cover), (await shelf.boundingBox()).height, (await next.boundingBox()).y];
    try {
      await page.goto('/#/pages/home/index');
      await expect(shelf.getByRole('status', { name: '正在加载最近阅读' })).toBeVisible();
      const initial = await geometry();
      const sweep = cover.locator('.skeleton-cover-shimmer');
      await expect(sweep).toHaveCSS('animation-name', /skeleton-cover-sweep/);
      await shelf.screenshot({ path: info.outputPath('list-pending.png') });
      releaseBooks();
      const second = shelf.getByRole('button', { name: '在微信读书打开：潮汐' });
      await expect(second.locator('img')).toHaveJSProperty('naturalWidth', 96);
      await shelf.screenshot({ path: info.outputPath('cover-pending.png') });
      await expect(sweep).toHaveCSS('animation-name', /skeleton-cover-sweep/);
      await expect(cover.locator('.cover-frame')).toHaveCount(0);
      await expect(shelf.getByRole('button', { name: '在微信读书打开：来信' }).locator('.cover-fallback')).toBeVisible();
      expect(await geometry()).toEqual(initial);
      releaseCover();
      await expect(cover.locator('img')).toHaveJSProperty('naturalWidth', 96);
      await expect(sweep).toHaveCount(0);
      await expect(cover.locator('.cover-frame')).toBeVisible();
      expect(await geometry()).toEqual(initial);
      await shelf.screenshot({ path: info.outputPath('cover-loaded.png') });
      // 同一本书换封面时只占位这一张，旁边已加载的图片继续显示。
      const previous = await second.locator('img').getAttribute('src');
      books[0].cover = '/shelf-new.svg';
      pendingCover = new Promise(resolve => { releaseCover = resolve; });
      await shelf.click({ position: { x: 4, y: 20 } });
      await expect(sweep).toBeVisible();
      await expect(second.locator('img')).toHaveAttribute('src', previous);
      await expect(cover.locator('.cover-frame')).toHaveCount(0);
      releaseCover();
      await expect(cover.locator('img')).toHaveJSProperty('naturalWidth', 96);
      await expect(sweep).toHaveCount(0);
      expect(await geometry()).toEqual(initial);
    } finally {
      releaseBooks();
      releaseCover();
    }
  });
}

test('窄屏书架周预览在加载、未读和短时阅读之间不跳动', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'week-preview-fixture'));
  const fixture = mergedHandlers({ connected: true, calls: [], cursors: [], books: [] });
  const statsPath = 'GET /api/home/sections/weread-stats';
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const seconds = Array(7).fill(0);
  apiMock({
    ...fixture,
    [statsPath]: async request => {
      if (new URL(request.url()).searchParams.get('granularity') !== 'week') return fixture[statsPath](request);
      await pending;
      const totalSeconds = seconds.reduce((sum, value) => sum + value, 0);
      const buckets = weekFixture().buckets.map((day, index) => ({ ...day, seconds: seconds[index] }));
      return { json: { code: 0, message: null, data: weekFixture({
        buckets, totalSeconds, elapsedDays: 7, dailyAverageSeconds: Math.round(totalSeconds / 7), previousPeriodEnd: '2026-11-01',
      }) } };
    },
  });
  const shelf = page.getByLabel('微信读书首页卡片', { exact: true });
  const week = shelf.getByRole('button', { name: '查看本周阅读统计' });
  const chart = week.locator('.preview-chart');
  const duration = week.locator('.preview-duration');
  const next = page.locator('[data-card-key="section.thoughts"]');
  const geometry = async () => [(await shelf.boundingBox()).height, (await next.boundingBox()).y, await stableBox(chart)];
  let loading;
  try {
    await page.goto('/#/pages/home/index');
    await expect(shelf).toContainText('暂无最近阅读');
    await expect(week.locator('.preview-skeleton')).toHaveCount(7);
    loading = await geometry();
    await shelf.screenshot({ path: info.outputPath('week-pending.png') });
  } finally {
    release();
  }
  await expect(duration).toHaveText('0分钟');
  await expect(week.locator('.day-label')).toHaveText(['一', '二', '三', '四', '五', '六', '日']);
  await expect(chart.locator('.day-empty')).toHaveCount(7);
  await expect(chart.locator('.preview-bar')).toHaveCount(0);
  expect(await geometry()).toEqual(loading);
  await shelf.screenshot({ path: info.outputPath('week-empty.png') });
  seconds[0] = 20;
  await shelf.click({ position: { x: 4, y: 20 } });
  await expect(duration).toHaveText('不足1分钟');
  await expect(chart.locator('.preview-bar')).toHaveCount(1);
  expect(await geometry()).toEqual(loading);
  seconds[1] = 12 * 3600 + 42 * 60;
  await shelf.click({ position: { x: 4, y: 20 } });
  await expect(duration).toHaveText('12小时42分钟');
  await expect(chart.locator('.preview-bar')).toHaveCount(2);
  const first = await chart.locator('.preview-bar').first().boundingBox();
  const empty = await chart.locator('.day-empty').first().boundingBox();
  expect(first.height).toBeGreaterThan(empty.height);
  expect(await geometry()).toEqual(loading);
  await shelf.screenshot({ path: info.outputPath('week-short-and-long.png') });
});

test('移除合并卡片时同步两个开关，第二项失败后恢复并可重试', async ({ page, apiMock }) => {
  const state = { connected: true, calls: [], cursors: [], books: [] };
  const fixture = mergedHandlers(state);
  const rows = fixture['GET /api/home/cards'].json.data;
  const writes = [];
  let fail = true;
  for (const row of rows.slice(0, 2)) {
    fixture['PUT /api/home/cards/' + row.cardKey] = request => {
      const { isEnabled } = request.postDataJSON();
      writes.push([row.cardKey, isEnabled]);
      if (fail && row.cardKey === 'section.weread') return { json: { code: 1, message: '模拟移除失败' } };
      row.isEnabled = isEnabled;
      return { json: { code: 0, message: null, data: rows } };
    };
  }
  apiMock(fixture);
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'remove-fixture'));
  await page.goto('/#/pages/home/index');
  const shelf = page.locator('[data-card-key="section.weread"]');
  await expect(shelf.locator('.day-label')).toHaveCount(7);
  await shelf.press('Shift+F10');
  const dialog = page.getByRole('dialog', { name: '微信读书卡片操作' });
  await expect(dialog).toContainText('移除「微信读书」和「阅读统计」卡片');
  const remove = dialog.getByRole('button', { name: '确定', exact: true });
  await remove.click();
  await expect(dialog.getByRole('alert')).toHaveText('模拟移除失败');
  expect(writes).toEqual([['section.weread-stats', 0], ['section.weread', 0], ['section.weread-stats', 1]]);
  await expect(shelf.locator('.day-label')).toHaveCount(7);
  fail = false;
  await remove.click();
  await expect(dialog).toHaveCount(0);
  await expect(shelf).toHaveCount(0);
  await expect(card(page)).toHaveCount(0);
  expect(rows.map(row => row.isEnabled)).toEqual([0, 0, 1]);
});

test.describe('微信读书书架横滑', () => {
  test.use({ hasTouch: true });

  test('仅本月阅读左右两边吸附，按住时跟手，本周和书封可自由停留', async ({ page, apiMock }) => {
    const books = Array.from({ length: 6 }, (_, index) => ({
      bookId: String(index + 1), title: '模拟书籍' + index, cover: '/static/reading-cover.jpg',
      readUpdateTime: '1791163200', progress: 42,
    }));
    const state = { connected: true, calls: [], cursors: [], books };
    apiMock(mergedHandlers(state));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install();
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'shelf-snap-fixture'));
    await page.goto('/#/pages/home/index');
    const shelf = page.getByLabel('微信读书首页卡片', { exact: true });
    const scroll = shelf.locator('.book-scroll .uni-scroll-view[style]').first();
    const week = shelf.getByRole('button', { name: '查看本周阅读统计' });
    const month = shelf.getByRole('button', { name: '查看本月阅读统计' });
    await expect(shelf.locator('.book-button')).toHaveCount(6);
    await expect(week.locator('.day-label')).toHaveCount(7);
    const rect = await stableBox(scroll);
    const left = () => scroll.evaluate(el => el.scrollLeft);
    const monthEnd = Math.round((await week.boundingBox()).x - (await month.boundingBox()).x);
    await expect.poll(left).toBe(monthEnd);
    const client = await page.context().newCDPSession(page);
    const swipe = async distance => {
      const startLeft = await left();
      // 用触摸时间戳模拟慢拖后停住再松手，避免测试机速度决定惯性距离。
      const start = Date.now() / 1000 - 1;
      const send = (type, dx, elapsed) => client.send('Input.dispatchTouchEvent', {
        type, timestamp: start + elapsed,
        touchPoints: type === 'touchEnd' ? [] : [{ x: rect.x + rect.width / 2 + dx, y: rect.y + rect.height / 2 }],
      });
      await send('touchStart', 0, 0);
      try {
        for (let i = 1; i <= 4; i++) await send('touchMove', distance * i / 4, i * 0.04);
        await expect.poll(left).not.toBe(startLeft);
        await stableBox(month);
        const held = await left();
        expect(Math.sign(startLeft - held)).toBe(Math.sign(distance));
        await page.clock.fastForward(250); // 超过停滚判定时间，手指未抬起仍不应吸附。
        expect(await left()).toBe(held);
        return held;
      } finally {
        await send('touchEnd', 0, 0.62);
      }
    };
    // 从收起位置向右短拖后收回，拖过中点则完整展开。
    await swipe(40);
    await expect.poll(left).toBe(monthEnd);
    await swipe(130);
    await expect.poll(left).toBe(0);
    await expect(month).toBeInViewport({ ratio: 1 });
    // 从展开位置反向验证两条边。
    await swipe(-40);
    await expect.poll(left).toBe(0);
    // 将时钟停在归位中段，再次反向拖动应立即接管，旧动画不能将书架拉回。
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 5000));
    const partial = await swipe(-60);
    await page.clock.runFor(290);
    const returning = await left();
    expect(returning).toBeGreaterThan(0);
    expect(returning).toBeLessThan(partial);
    await swipe(-130);
    await page.clock.resume();
    await expect.poll(left).toBe(monthEnd);
    const closed = await month.boundingBox();
    expect(Math.round(closed.x + closed.width)).toBe(Math.round(rect.x));
    for (const distance of [-40, -100]) {
      const released = await swipe(distance);
      await page.clock.fastForward(250);
      expect(await left()).toBe(released);
    }
    await scroll.hover();
    await page.mouse.wheel(24 - (await left()), 0);
    await expect.poll(left).toBe(0);
    await page.mouse.wheel(monthEnd - 24, 0);
    await expect.poll(left).toBe(monthEnd);
    await expect(month).not.toBeInViewport();
    await expect(page).toHaveURL(/\/pages\/home\/index$/);
    expect(state.cursors).toEqual([null]);
  });
});

for (const width of [320, 390, 438, 820, 1440]) for (const theme of ['light', 'dark']) {
  test(`合并微信读书默认定位本周、滑动查看月统计和书架 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(mode => {
      localStorage.setItem('aio-life-mobile.theme.v1', mode);
      localStorage.setItem('aio-life-mobile.access-token.v1', 'merged-fixture');
    }, theme);
    const books = Array.from({ length: 7 }, (_, index) => ({
      bookId: String(index + 1), title: ['山间来信', '潮汐', '一本特别长的模拟书名用来检查截断效果'][index % 3],
      cover: index % 3 === 0 ? '/static/reading-cover.jpg' : '/fixture-cover-' + index + '.svg', readUpdateTime: '1791163200', progress: 42,
      deepLink: 'https://weread.qq.com/web/reader/fixture-' + index,
    }));
    await page.route('**/fixture-cover-*.svg', route => {
      const index = Number(route.request().url().match(/(\d+)\.svg/)[1]);
      const art = index % 3 === 1
        ? '<rect width="96" height="144" fill="#1e354d"/><text x="10" y="34" font-size="22" fill="#fff">潮 汐</text><path d="M0 60 Q30 108 65 60 T130 60" fill="none" stroke="#88b6be" stroke-width="3"/>'
        : '<rect width="96" height="144" fill="#f2f0eb"/><rect x="7" y="9" width="82" height="42" fill="#c55834"/><text x="10" y="35" font-size="17" fill="#fff">远方纪事</text><circle cx="60" cy="97" r="27" fill="#313333"/>';
      return route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="144">${art}</svg>` });
    });
    const state = { connected: true, calls: [], cursors: [], books };
    let release;
    state.gate = new Promise(resolve => { release = resolve; });
    await page.clock.install({ time: new Date('2026-11-08T12:00:00') });
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    const requests = [];
    const ok = data => ({ json: { code: 0, message: null, data } });
    apiMock({
      ...mergedHandlers(state),
      'GET /api/weread/connection': ok({ connected: true }),
      'POST /api/weread/sync': request => {
        const mode = new URL(request.url()).searchParams.get('mode');
        requests.push(['sync', mode]);
        const data = mode === 'monthly' ? monthFixture() : weekFixture();
        const readTimes = Object.fromEntries(data.buckets.map(day => [Date.parse(day.key + 'T00:00:00+08:00') / 1000, day.seconds]));
        return ok({ shelf: { books: [] }, notebooks: { books: [] }, stats: {
          readTimes, totalReadTime: data.totalSeconds, dayAverageReadTime: data.dailyAverageSeconds,
          readDays: data.buckets.filter(day => day.seconds > 0).length,
        } });
      },
      'GET /api/weread/stats': request => {
        requests.push(['stats', new URL(request.url()).searchParams.get('mode')]);
        return ok({ totalReadTime: 10800 });
      },
    });
    await page.goto('/#/pages/home/index');
    const shelf = page.getByLabel('微信读书首页卡片', { exact: true });
    const scroll = shelf.locator('.book-scroll .uni-scroll-view[style]').first();
    const week = shelf.getByRole('button', { name: '查看本周阅读统计' });
    const month = shelf.getByRole('button', { name: '查看本月阅读统计' });
    const geometry = async () => ({
      height: (await shelf.boundingBox()).height,
      top: (await page.locator('[data-card-key="section.thoughts"]').boundingBox()).y,
    });
    const atStart = async tile => Math.round((await tile.boundingBox()).x - (await scroll.boundingBox()).x);
    const capture = name => shelf.screenshot({ path: info.outputPath('merged-' + name + '.png') });
    await expect(week.locator('.day-label')).toHaveCount(7);
    await expect(shelf.getByRole('status', { name: '正在加载最近阅读' })).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    const initial = await geometry();
    await expect.poll(() => atStart(week)).toBe(12);
    await capture('loading');
    release();
    await expect(shelf.locator('.book-button')).toHaveCount(6);
    await expect.poll(() => atStart(week)).toBe(12);
    await expect(month).not.toBeInViewport();
    await expect(week.locator('.preview-duration')).toHaveText('2小时30分钟');
    if (width < 768) {
      const panel = await week.boundingBox();
      expect(panel.width / panel.height).toBeGreaterThan(1.18);
      await expect(week.locator('.preview-extra')).toHaveCount(0);
      if (width >= 390) await expect(shelf.locator('.book-button').nth(1)).toBeInViewport({ ratio: 1 });
    } else {
      await expect(week).toContainText('日均 30分钟');
      await expect(week).toContainText('较上周 +25%');
      expect(initial.height).toBe(width >= 1024 ? 280 : 250);
    }
    await expect(week.locator('.day-label')).toHaveText(['一', '二', '三', '四', '五', '六', '日']);
    await expect(week.locator('.preview-bar')).toHaveCount(6);
    const days = week.locator('.preview-day');
    await expect(days.nth(2)).toHaveAttribute('aria-label', '11月4日，未阅读');
    await expect(days.nth(2).locator('.preview-bar')).toHaveCount(0);
    await expect(days.nth(2).locator('.day-empty')).toBeVisible();
    // 周五 20 分钟恰好是周日 40 分钟的一半，未阅读的日期仍占据同一列。
    const friday = await days.nth(4).locator('.preview-bar').boundingBox();
    const sunday = await days.nth(6).locator('.preview-bar').boundingBox();
    expect(friday.height).toBeCloseTo(sunday.height / 2);
    expect(friday.y + friday.height).toBeCloseTo(sunday.y + sunday.height);
    await expect(shelf.locator('.book-button')).toHaveText(Array(6).fill(''));
    await expect(shelf.locator('.book-cover')).toHaveCount(6);
    // 周、月摘要复用首页的玻璃材质，高光和阴影不改变书封对齐与点击区。
    const tiles = await shelf.locator('.preview, .book-cover').evaluateAll(elements => elements.map(element => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return { top: Math.round(rect.top), height: Math.round(rect.height), radius: style.borderRadius, overflow: style.overflow };
    }));
    const bounds = { top: tiles[0].top, height: tiles[0].height, overflow: 'hidden' };
    expect(tiles.slice(0, 2)).toEqual(Array(2).fill({ ...bounds, radius: '12px' }));
    expect(tiles.slice(2)).toEqual(Array(6).fill({ ...bounds, radius: '8px' }));
    for (const tile of [week, month]) {
      await expect(tile).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(tile).toHaveCSS('backdrop-filter', /blur\(/);
      await expect(tile).toHaveCSS('background-image', /radial-gradient/);
      await expect(tile).toHaveCSS('box-shadow', /inset/);
      await expect(tile.locator('.preview-bar').first()).toHaveCSS('background-image', /linear-gradient/);
      await expect(tile).toHaveCSS('border-bottom-width', '0px');
      const left = (await tile.locator('.preview-title').boundingBox()).x;
      expect(left).toBeGreaterThan((await tile.boundingBox()).x);
      for (const content of ['.preview-duration', '.preview-chart']) {
        expect((await tile.locator(content).boundingBox()).x).toBeCloseTo(left, 0);
      }
    }
    await expect(shelf.locator('.book-list')).toHaveCSS('overflow', 'visible');
    for (const column of await shelf.locator('.preview-column').all()) {
      await expect(column).toHaveCSS('overflow', 'visible');
    }
    const viewport = await scroll.boundingBox();
    expect(viewport.y + viewport.height).toBeGreaterThan(tiles[0].top + tiles[0].height);
    await expect(shelf.locator('.book-button').first()).toBeInViewport({ ratio: 1 });
    expect(await geometry()).toEqual(initial);
    await capture('week');
    const period = label => page.getByRole('button', { name: label, exact: true });
    const dashboard = page.locator('.weread-dashboard');
    const openDashboard = async (tile, mode, label, days) => {
      await tile.click();
      await expect(page).toHaveURL(new RegExp('/pages/records/weread\\?mode=' + mode + '$'));
      await expect(period('阅读看板')).toHaveAttribute('aria-pressed', 'true');
      await expect(period(label)).toHaveAttribute('aria-pressed', 'true');
      await expect(dashboard.locator('.weread-stats-bar-hit')).toHaveCount(days);
      await waitForMotion(page);
      await dashboard.screenshot({ path: info.outputPath('dashboard-' + mode + '.png') });
    };
    const returnHome = async () => {
      await period('返回').click();
      await expect(page).toHaveURL(/\/pages\/home\/index$/);
      await waitForMotion(page);
      await expect(shelf).toBeVisible();
    };
    await openDashboard(week, 'weekly', '周', 7);
    expect(state.cursors).toEqual([null]);
    await expect(dashboard.locator('.stat-value')).toHaveText(['2小时30分', '6 天', '30分钟']);
    expect(requests).toEqual([['sync', 'weekly']]);
    await returnHome();
    // 看板同步成功后，返回首页会按数据版本重新拉取首屏。
    await expect.poll(() => state.cursors).toEqual([null, null]);
    await scroll.hover();
    await page.mouse.wheel(-500, 0);
    await expect.poll(() => atStart(month)).toBe(12);
    const tracks = month.locator('.month-track');
    await expect(tracks).toHaveCount(30);
    await expect(tracks.nth(1)).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(tracks.nth(1).locator('.preview-bar')).toHaveCount(0);
    const peak = await tracks.first().boundingBox();
    const empty = await tracks.nth(1).boundingBox();
    const half = await tracks.nth(6).locator('.preview-bar').boundingBox();
    expect(empty.height).toBe(peak.height);
    expect(half.height).toBeCloseTo(peak.height / 2);
    expect(half.y + half.height).toBeCloseTo(peak.y + peak.height);
    await capture('month');
    await expect(week).toBeInViewport({ ratio: 1 });
    await openDashboard(month, 'monthly', '月', 30);
    expect(state.cursors).toEqual([null, null]);
    await expect(dashboard.locator('.stat-value')).toHaveText(['3小时20分', '10 天', '33分钟']);
    expect(requests).toEqual([['sync', 'weekly'], ['sync', 'monthly']]);
    await period('年').click();
    await expect(period('年')).toHaveAttribute('aria-pressed', 'true');
    expect(requests.at(-1)).toEqual(['stats', 'annually']);
    await returnHome();
    await expect.poll(() => state.cursors).toEqual([null, null, null]);
    await expect(shelf).toHaveAttribute('aria-busy', 'false');
    state.gate = new Promise(resolve => { release = resolve; });
    await scroll.hover();
    await page.mouse.wheel(3000, 0);
    const more = shelf.getByRole('status', { name: '正在加载更多书籍' });
    await expect(more.locator('.skeleton-cover-shimmer')).toHaveCount(1);
    await page.mouse.wheel(3000, 0);
    await expect(more).toBeInViewport({ ratio: 1 });
    await expect(shelf.locator('.book-button')).toHaveCount(6);
    await expect(shelf.locator('.loading-track, .refresh-dots')).toHaveCount(0);
    expect(await geometry()).toEqual(initial);
    await capture('append');
    release();
    await expect(shelf.locator('.book-button')).toHaveCount(7);
    await expect(more).toHaveCount(0);
    expect(state.cursors).toEqual([null, null, null, 'next']);
    await page.mouse.wheel(-3000, 0);
    await expect.poll(() => atStart(month)).toBe(12);
    state.books = [];
    state.gate = new Promise(resolve => { release = resolve; });
    let releaseStats;
    state.monthGate = new Promise(resolve => { releaseStats = resolve; });
    const refresh = () => shelf.click({ position: { x: 4, y: 20 } });
    await refresh();
    const updating = shelf.getByRole('status', { name: '正在刷新微信读书' });
    await expect(shelf).toHaveAttribute('aria-busy', 'true');
    await expect(month).toHaveAttribute('aria-busy', 'true');
    await expect(updating.locator('.refresh-dot')).toHaveCount(3);
    await expect(shelf.locator('.preview-column [role="status"], .loading-track')).toHaveCount(0);
    await expect(shelf.getByRole('status')).toHaveCount(1);
    await expect(shelf.locator('.book-button')).toHaveCount(7);
    expect(await geometry()).toEqual(initial);
    await capture('refresh');
    release();
    await expect(shelf).toContainText('暂无最近阅读');
    await expect(updating).toBeVisible();
    releaseStats();
    await expect(updating).toHaveCount(0);
    await expect(shelf).toHaveAttribute('aria-busy', 'false');
    await expect.poll(() => atStart(week)).toBe(12);
    expect(await geometry()).toEqual(initial);
    await capture('empty');
    state.fail = true;
    await refresh();
    const retry = shelf.getByRole('button', { name: '重试本周阅读' });
    await expect(retry).toContainText('刷新失败');
    await expect(shelf).toHaveAttribute('aria-busy', 'false');
    await capture('error');
    const previous = state.cursors.length;
    state.fail = false;
    await retry.click();
    await expect(week).toBeVisible();
    expect(state.cursors).toHaveLength(previous);
    state.books = [books[2]];
    await refresh();
    await expect(shelf.locator('.book-button')).toHaveCount(1);
    await expect.poll(() => atStart(week)).toBe(12);
    await expect(shelf.locator('.book-button')).toHaveText('');
    await expect(shelf.getByRole('button', { name: '在微信读书打开：' + books[2].title, exact: true })).toBeVisible();
    await capture('single');
    expect(await geometry()).toEqual(initial);
    expect(pageErrors).toEqual([]);
  });
}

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
  const week = await expectSequentialBars(animated);
  expect(week.times[0].duration).toBeGreaterThan(week.times[2].duration);
  expect(week.end).toBeGreaterThan(1400);
  expect(week.end).toBeLessThan(2000);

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
  const month = await expectBarTimings(animated);
  expect(month.times[0].duration).toBeGreaterThan(month.times[1].duration);
  await expect(sharedDate.locator('.weread-stats-bar')).toHaveCSS('animation-delay', month.times[2].delay / 1000 + 's');
  await expect(lastDate.locator('.weread-stats-bar')).toHaveCSS('animation-delay', month.times[9].delay / 1000 + 's');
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

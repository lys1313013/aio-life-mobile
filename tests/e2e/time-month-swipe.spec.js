const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { waitForMotion } = require('./support/motion');

const monthStart = '2027-01-01';
const previousMonthEnd = '2026-12-31';
const records = [previousMonthEnd, monthStart].map((date, index) => ({
  id: `922337203685477580${index}`, date, categoryId: '1',
  startMinute: 480, endMinute: 1079, title: `模拟时迹 ${date}`,
}));
const response = data => ({ json: { code: 0, message: null, data } });
const offsetFromEnd = el => Math.abs(el.scrollWidth - el.clientWidth - el.scrollLeft);

async function openTimeline(page, apiMock, width, theme, holdRange) {
  await page.setViewportSize({ width, height: 844 });
  await page.clock.setFixedTime(new Date(monthStart + 'T18:00:00'));
  await page.emulateMedia({ colorScheme: theme });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'month-swipe-fixture'));
  apiMock({
    'GET /api/auth/secondary-lock/menus': response([]),
    'GET /api/menu/visuals': response({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/timeTrackerCategory/all': response([{ id: '1', name: '工作', color: '#1677ff' }]),
    'GET /api/timeRecord/query': request => response(records.filter(record => record.date === new URL(request.url()).searchParams.get('date'))),
    'GET /api/timeRecord/queryByDateRange': async request => {
      const query = new URL(request.url()).searchParams;
      await holdRange?.(query.get('startDate'));
      return response(records.filter(record => record.date >= query.get('startDate') && record.date <= query.get('endDate')));
    },
  });
  await page.goto('/#/pages/time/index');
  await expect(page.locator('.time-main-panel')).toHaveAttribute('aria-busy', 'false');
}

test('时迹顶部日期跟随翻周，取消回弹，箭头和选日保持同向动效', async ({ page, apiMock }) => {
  const ranges = [];
  await openTimeline(page, apiMock, 390, 'light', start => { ranges.push(start); });
  const pager = page.locator('.time-period-pager');
  const header = page.locator('.date-switch');
  const date = header.locator('.date-value');
  const button = name => page.getByRole('button', { name, exact: true });
  await waitForMotion(page);
  await expect.poll(() => ranges).toContain('2027-01-04');
  const arrows = () => header.locator('.date-step').evaluateAll(nodes => nodes.map(el => el.getBoundingClientRect().x));
  const initial = await arrows();
  const origin = await stableBox(date);
  const calls = ranges.slice();
  const box = await stableBox(pager);
  const x = box.x + box.width * 0.1, y = box.y + 140;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, fraction) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: fraction == null ? [] : [{ x: x + box.width * fraction, y }],
  });
  try {
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await touch('touchStart', 0);
    await touch('touchMove', 0.25);
    await expect(pager).toHaveAttribute('data-phase', 'dragging');
    expect((await date.boundingBox()).x).toBeGreaterThan(origin.x);
    await touch('touchMove', 0.75);
    const previous = header.locator('.date-layer').filter({ hasText: '2026-12-25' });
    expect((await previous.boundingBox()).x).toBeLessThan(origin.x);
    expect(Number(await previous.evaluate(el => getComputedStyle(el).opacity))).toBeGreaterThan(0.5);
    await expect(date).toHaveCSS('opacity', '0');
    expect(await arrows()).toEqual(initial);
    await touch('touchCancel');
    await expect(pager).toHaveAttribute('data-phase', 'idle');
    await expect(header.locator('.date-picker')).toHaveText(monthStart);
    await expect(date).toHaveCSS('opacity', '1');
    expect(await date.boundingBox()).toEqual(origin);
    expect(ranges).toEqual(calls);
  } finally { await cdp.detach(); }

  await header.evaluate(root => {
    root.slides = [];
    root.addEventListener('transitionrun', event => {
      const layer = event.target;
      if (event.propertyName === 'transform' && layer.matches('.date-layer[aria-hidden="true"]')) {
        root.slides.push(Math.sign(parseFloat(layer.style.transform.split('(')[1])));
      }
    });
  });
  async function changed(value, direction) {
    await expect(header.locator('.date-picker')).toHaveText(value);
    await expect(date).toHaveText(value);
    await expect(date).toHaveCSS('opacity', '1');
    expect(await header.evaluate(root => root.slides.splice(0))).toEqual([direction]);
    expect(await arrows()).toEqual(initial);
  }
  await button('上一周期').click();
  await changed('2026-12-25', 1);
  await button('下一周期').click();
  await changed(monthStart, -1);
  await button('选择日期').click();
  await button('2027-01-03').click();
  await changed('2027-01-03', -1);
  await button('选择 2027-01-01').click();
  await changed(monthStart, 1);
  await button('下一周期').click();
  await button('下一周期').click();
  await button('上一周期').click();
  await expect(header.locator('.date-picker')).toHaveText('2027-01-08');
  await expect(pager.locator('.column-heading[aria-current="date"]')).toHaveAccessibleName('选择 2027-01-08');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await button('上一周期').click();
  await expect(date).toHaveText(monthStart);
  await expect(date).toHaveCSS('transition-duration', '0s');
  await expect(date).toHaveCSS('opacity', '1');
});

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`月时间轴跨年滑动衔接月末和月初 ${width} ${theme}`, async ({ page, apiMock }) => {
    await openTimeline(page, apiMock, width, theme);
    await page.getByRole('button', { name: '月视图', exact: true }).click();
    const panel = page.locator('.time-main-panel');
    const pager = page.locator('.time-period-pager');
    const current = pager.locator('.time-period-pane[aria-hidden="false"]');
    const timelineScroll = '.timeline-scroll .uni-scroll-view-scrollbar-hidden';
    const currentScroll = current.locator(timelineScroll);
    const preview = pager.locator('.time-period-preview');
    const date = page.locator('.date-value');
    await expect(panel).toHaveAttribute('aria-busy', 'false');
    await expect(currentScroll).toHaveCSS('scrollbar-width', 'none');
    await expect(current.getByRole('button', { name: `选择 ${monthStart}` })).toBeInViewport();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    async function drag(step) {
      await expect(pager).toHaveAttribute('data-phase', 'idle');
      const box = await stableBox(currentScroll);
      const x = box.x + box.width * (step < 0 ? 0.2 : 0.8), y = box.y + 140;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - step * 140, y }] });
      await expect(pager).toHaveAttribute('data-phase', 'dragging');
      const target = step < 0 ? previousMonthEnd : monthStart;
      await expect(page.locator('.date-picker').getByText(target, { exact: true })).toHaveCount(1);
      await expect(preview.locator('.column-heading[aria-current="date"][aria-label="选择 ' + target + '"]')).toHaveCount(1);
    }
    async function land(targetDate) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(date).toHaveText(targetDate);
      await expect(pager).toHaveAttribute('data-phase', 'idle');
      await expect(panel).toHaveAttribute('aria-busy', 'false');
      await expect(current.getByRole('button', { name: `选择 ${targetDate}` })).toBeInViewport();
      await expect(current.getByText(`模拟时迹 ${targetDate}`, { exact: true })).toBeInViewport();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    try {
      await drag(-1);
      const previousPreview = preview.filter({ has: page.locator(`[aria-label="选择 ${previousMonthEnd}"]`) });
      await expect.poll(() => previousPreview.locator(timelineScroll).evaluate(offsetFromEnd)).toBeLessThan(2);
      await land(previousMonthEnd);
      await expect.poll(() => currentScroll.evaluate(offsetFromEnd)).toBeLessThan(2);
      await page.screenshot({ path: `artifacts/time-month-swipe/${width}-${theme}-previous.png` });

      await drag(1);
      await land(monthStart);
      await expect.poll(() => currentScroll.evaluate(el => el.scrollLeft)).toBe(0);
      await page.screenshot({ path: `artifacts/time-month-swipe/${width}-${theme}-next.png` });
    } finally {
      await cdp.detach();
    }
  });
}

for (const input of ['鼠标拖动', '触控板横滑']) {
  test(`时迹 H5 ${input}双向翻周、月内滚动与边界翻月`, async ({ page, apiMock }) => {
    await openTimeline(page, apiMock, 1440, 'light');
    const pager = page.locator('.time-period-pager');
    const scroll = pager.locator('.time-period-pane[aria-hidden="false"] .timeline-scroll .uni-scroll-view-scrollbar-hidden');
    const date = page.locator('.date-value');
    async function slide(step) {
      const box = await stableBox(scroll);
      const x = box.x + box.width / 2, y = box.y + 140;
      await page.mouse.move(x, y);
      if (input === '鼠标拖动') {
        await page.mouse.down();
        await page.mouse.move(x - step * 140, y, { steps: 6 });
        await page.mouse.up();
      } else {
        await page.mouse.wheel(step * 140, 0);
      }
    }
    async function turn(step, expected) {
      await slide(step);
      await expect(date).toHaveText(expected);
      await expect(pager).toHaveAttribute('data-phase', 'idle');
      await expect(page.locator('.time-main-panel')).toHaveAttribute('aria-busy', 'false');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    await turn(1, '2027-01-08');
    await turn(-1, monthStart);
    await page.getByRole('button', { name: '月视图', exact: true }).click();
    await expect(page.locator('.time-main-panel')).toHaveAttribute('aria-busy', 'false');
    await turn(-1, previousMonthEnd);
    await expect.poll(() => scroll.evaluate(offsetFromEnd)).toBeLessThan(2);
    await turn(1, monthStart);
    await slide(1);
    await expect.poll(() => scroll.evaluate(el => el.scrollLeft)).toBeGreaterThan(100);
    await expect(date).toHaveText(monthStart);
    await expect(pager).toHaveAttribute('data-phase', 'idle');
  });
}

for (const [period, pendingStart, previousDate, returnDate] of [
  ['周', '2026-12-14', '2026-12-25', monthStart],
  ['月', '2026-11-01', previousMonthEnd, monthStart],
]) {
  test(`时迹${period}视图已有缓存时无需等对比数据即可滑回`, async ({ page, apiMock }) => {
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    const panel = page.locator('.time-main-panel');
    const date = page.locator('.date-value');
    const pager = page.locator('.time-period-pager');
    const cdp = await page.context().newCDPSession(page);
    async function swipe(step) {
      const box = await stableBox(pager);
      const x = box.x + box.width / 2, y = box.y + 160;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - step * 120, y }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    try {
      await openTimeline(page, apiMock, 390, 'light', start => start === pendingStart ? pending : undefined);
      if (period === '月') await page.getByRole('button', { name: '月视图', exact: true }).click();
      await expect(panel).toHaveAttribute('aria-busy', 'false');
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
      await swipe(-1);
      await expect(date).toHaveText(previousDate);
      await expect(panel).toHaveAttribute('aria-busy', 'true');
      await expect(panel.getByRole('status', { name: '正在加载时迹' })).toHaveCount(0);
      await swipe(1);
      await expect(date).toHaveText(returnDate);
      await expect(panel).toHaveAttribute('aria-busy', 'false');
      release();
      await expect(panel.getByText(`模拟时迹 ${monthStart}`, { exact: true })).toBeInViewport();
    } finally {
      release();
      await cdp.detach();
    }
  });
}

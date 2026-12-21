const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');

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

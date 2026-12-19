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

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`月时间轴跨年滑动衔接月末和月初 ${width} ${theme}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.clock.setFixedTime(new Date(monthStart + 'T18:00:00'));
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'month-swipe-fixture'));
    apiMock({
      'GET /api/auth/secondary-lock/menus': response([]),
      'GET /api/menu/visuals': response({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      'GET /api/timeTrackerCategory/all': response([{ id: '1', name: '工作', color: '#1677ff' }]),
      'GET /api/timeRecord/query': request => response(records.filter(record => record.date === new URL(request.url()).searchParams.get('date'))),
      'GET /api/timeRecord/queryByDateRange': request => {
        const query = new URL(request.url()).searchParams;
        return response(records.filter(record => record.date >= query.get('startDate') && record.date <= query.get('endDate')));
      },
    });
    await page.goto('/#/pages/time/index');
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

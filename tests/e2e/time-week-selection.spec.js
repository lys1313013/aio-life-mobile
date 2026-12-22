const { test, expect } = require('./support/test');
const { dismissModal } = require('./modal');
const { waitForMotion } = require('./support/motion');
const palettes = require('../../src/theme.json');
const { weights } = require('../../src/styles/typography.json');

const ok = data => ({ json: { code: 0, message: null, data } });
const today = '2026-12-19';
const records = [14, 15, 16, 17, 18, 19].flatMap(day => [
  { id: day + '1', date: '2026-12-' + day, categoryId: '1', startMinute: 0, endMinute: 449, title: '休息' },
  { id: day + '2', date: '2026-12-' + day, categoryId: '2', startMinute: 540, endMinute: 719, title: '工作' },
]);

for (const width of [320, 390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`时迹默认周视图，日期标记跟随日历、列头和翻周 ${width} ${theme}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await page.clock.install({ time: new Date(today + 'T15:00:00') });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'week-fixture'));
    const ranges = [];
    const categories = ok([
      { id: '1', name: '休息', color: '#faad14' }, { id: '2', name: '工作', color: '#1677ff' },
    ]);
    apiMock({
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      'GET /api/timeTrackerCategory/list': categories,
      'GET /api/timeTrackerCategory/all': categories,
      'GET /api/timeRecord/queryByDateRange': request => {
        const params = new URL(request.url()).searchParams;
        const start = params.get('startDate'), end = params.get('endDate');
        ranges.push([start, end]);
        return ok(records.filter(row => row.date >= start && row.date <= end));
      },
      'GET /api/timeRecord/relateTypes': ok([]),
      'GET /api/timeRecord/recommendNext': request => {
        const date = new URL(request.url()).searchParams.get('date');
        expect(date).toBe('2026-12-16');
        return ok({ records: records.filter(row => row.date === date), recommend: { date, categoryId: '1', startMinute: 720, endMinute: 779 } });
      },
    });
    const button = name => page.getByRole('button', { name, exact: true });
    const marked = page.locator('.column-heading[aria-current="date"]');
    const unmarked = page.locator('.column-heading[aria-current="false"]').first();
    const selectedRgb = palettes[theme].tabSelectedColor.slice(1).match(/../g).map(hex => parseInt(hex, 16)).join(', ');
    async function checkDate(date) {
      await expect(page.locator('.date-value')).toHaveText(date);
      await expect(marked).toHaveCount(1);
      await expect(marked).toHaveAccessibleName('选择 ' + date);
      await expect(marked).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(marked.locator('.column-label')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(unmarked.locator('.column-label')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      for (const label of ['.column-weekday', '.column-date']) {
        await expect(marked.locator(label)).toHaveCSS('color', `rgb(${selectedRgb})`);
        await expect(marked.locator(label)).toHaveCSS('font-weight', String(weights.strong));
        await expect(unmarked.locator(label)).toHaveCSS('font-weight', String(weights.regular));
      }
    }
    await page.goto('/#/pages/time/index');
    await expect(button('周视图')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.timeline-column')).toHaveCount(7);
    await expect(page.locator('.timeline-event')).toHaveCount(12);
    await expect(page.locator('.time-statistics .mini-chart')).toBeVisible();
    const scroll = page.locator('.time-scroll > .uni-scroll-view > .uni-scroll-view');
    await expect(scroll).toHaveCSS('scrollbar-width', 'none');
    await expect(scroll).toHaveCSS('overflow-y', 'auto');
    await checkDate(today);
    await expect(marked).toBeInViewport({ ratio: 0.99 });
    expect(ranges).toContainEqual(['2026-12-14', '2026-12-20']);
    const initial = ranges.length;
    await button('选择日期').click();
    await button('2026-12-20').click();
    await checkDate('2026-12-20');
    await expect(marked).toBeInViewport({ ratio: 0.99 });
    await button('选择 2026-12-16').click();
    await checkDate('2026-12-16');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(ranges).toHaveLength(initial);
    await waitForMotion(page);
    await page.screenshot({ path: `artifacts/week-selection/${width}-${theme}.png` });
    await button('新增时迹').click();
    await expect(button('记录日期')).toContainText('12月16日');
    await dismissModal(page);
    await button('下一周期').click();
    await checkDate('2026-12-23');
    await button('上一周期').click();
    await checkDate('2026-12-16');
    await button('月视图').click();
    await checkDate('2026-12-16');
    await button('选择 2026-12-07').click();
    await checkDate('2026-12-07');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await marked.click();
    await checkDate('2026-12-07');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await waitForMotion(page);
    await page.screenshot({ path: `artifacts/week-selection/month-${width}-${theme}.png` });
  });
}

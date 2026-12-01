const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const fs = require('node:fs');
const { detail, section } = require('../../src/styles/spacing.json');

const minutes = [3, 6, 8, 8, 0, 9, 26];
const ok = data => ({ json: { code: 0, message: null, data } });
// 同一瞬间在 UTC 是周日、上海是周一；fixture 必须对应浏览器选中的本地日期。
for (const [timezoneId, mondayDay] of [['UTC', 9], ['Asia/Shanghai', 16]]) {
test.describe(`浏览器时区 ${timezoneId}`, () => {
  test.use({ timezoneId });
  // 微信读书的时间戳仍按北京时间零点生成，不依赖运行测试的 Node 时区或当天日期。
  const firstDay = Date.UTC(2026, 10, mondayDay) / 1000 - 8 * 3600;
  const readTimes = Object.fromEntries([
    [firstDay - 86400, 60 * 50],
    ...minutes.flatMap((value, index) => value ? [[firstDay + index * 86400, value * 60]] : []),
  ]);

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`微信读书周趋势保留七天刻度 ${width} ${theme}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await page.clock.setFixedTime(new Date('2026-11-15T19:00:00Z'));
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'weread-chart-fixture'));
    let syncMode = '';
    let releaseSync;
    const syncResponse = new Promise(resolve => { releaseSync = resolve; });
    apiMock({
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/weread/connection': ok({ connected: true }),
      'POST /api/weread/sync': async request => {
        syncMode = new URL(request.url()).searchParams.get('mode');
        await syncResponse;
        return ok({
          shelf: { books: [] }, notebooks: { books: [] }, stats: { readTimes },
        });
      },
    });
    await page.goto('/#/pages/records/weread');
    const skeleton = page.getByRole('status', { name: '正在加载微信读书' });
    let placeholderChart;
    try {
      await expect(skeleton).toBeVisible();
      placeholderChart = await skeleton.locator('.dashboard-grid .card').first().boundingBox();
      const metricGaps = await skeleton.locator('.placeholder-label').evaluateAll(labels => labels.map(label =>
        label.nextElementSibling.getBoundingClientRect().top - label.getBoundingClientRect().bottom));
      expect(metricGaps).toHaveLength(4);
      expect(metricGaps.every(gap => gap >= detail)).toBe(true);
      fs.mkdirSync('artifacts/weread-weekly-chart', { recursive: true });
      await page.screenshot({ path: `artifacts/weread-weekly-chart/${timezoneId.replace('/', '-')}-${width}-${theme}-loading.png`, animations: 'disabled' });
    } finally {
      releaseSync();
    }
    const chart = page.getByRole('figure', { name: '阅读时长趋势' });
    await expect(chart.locator('.chart-extreme-label')).toHaveText(minutes.filter(Boolean).map(String));
    expect(syncMode).toBe('weekly');
    await expect(page.getByRole('button', { name: '周', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('status', { name: /^统计周 / })).toHaveText(`11/${mondayDay} – 11/${mondayDay + 6}`);
    await expect(chart.locator('.chart-x-label')).toHaveText(Array.from({ length: 7 }, (_, index) => `11/${mondayDay + index}`));
    await expect(chart.locator('.chart-selected-label, .mini-chart-values, .chart-tooltip')).toHaveCount(0);
    await expect(page.getByText('暂无阅读排行', { exact: true })).toBeVisible();
    const chartBox = await stableBox(chart);
    expect(Math.abs(placeholderChart.y - chartBox.y)).toBeLessThanOrEqual(section);
    expect(Math.abs(placeholderChart.height - chartBox.height)).toBeLessThanOrEqual(section);
    await chart.screenshot({ path: `artifacts/weread-weekly-chart/${timezoneId.replace('/', '-')}-${width}-${theme}.png` });
  });
}
});
}

test('微信读书左右逐期切换，失败后重试同一周期', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.clock.setFixedTime(new Date('2026-01-07T10:00:00Z'));
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'weread-chart-fixture'));
  const requests = [];
  apiMock({
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/weread/connection': ok({ connected: true }),
    'POST /api/weread/sync': ok({ shelf: { books: [] }, notebooks: { books: [] }, stats: { totalReadTime: 3600 } }),
    'GET /api/weread/stats': request => {
      const params = new URL(request.url()).searchParams;
      requests.push([params.get('mode'), params.get('baseTime')]);
      if (requests.length === 1) return { json: { code: 1, message: '模拟读取统计失败', data: null } };
      return ok({ totalReadTime: requests.length * 3600 });
    },
  });
  const baseTime = (year, month, day) => String(Date.UTC(year, month - 1, day) / 1000 - 8 * 3600);
  await page.goto('/#/pages/records/weread');
  const chart = page.getByRole('figure', { name: '阅读时长趋势' });
  const range = page.getByRole('group', { name: '统计范围' });
  const period = range.getByRole('status');
  const previousWeek = range.getByRole('button', { name: '上一周', exact: true });
  const nextWeek = range.getByRole('button', { name: '下一周', exact: true });
  await expect(period).toHaveText('1/5 – 1/11');
  await expect(nextWeek).toBeDisabled();
  await previousWeek.press('Enter');
  await expect(page.getByRole('alert')).toHaveAccessibleName('更新失败：模拟读取统计失败');
  await expect(period).toHaveText('1/5 – 1/11');
  await expect(chart).toContainText('1小时');
  await page.getByRole('button', { name: '重试', exact: true }).click();
  await expect(period).toHaveAccessibleName('统计周 2025-12-29 至 2026-01-04');
  await expect(period).toHaveText('12/29 – 1/4');
  await expect(chart).toContainText('2小时');
  expect(requests).toEqual([['weekly', baseTime(2025, 12, 29)], ['weekly', baseTime(2025, 12, 29)]]);

  await nextWeek.click();
  await expect(period).toHaveText('1/5 – 1/11');
  await expect(nextWeek).toBeDisabled();
  expect(requests.at(-1)).toEqual(['weekly', baseTime(2026, 1, 5)]);

  await page.getByRole('button', { name: '月', exact: true }).click();
  await expect(period).toHaveText('2026年1月');
  const nextMonth = range.getByRole('button', { name: '下个月', exact: true });
  await expect(nextMonth).toBeDisabled();
  await range.getByRole('button', { name: '上个月', exact: true }).click();
  await expect(period).toHaveText('2025年12月');
  expect(requests.at(-1)).toEqual(['monthly', baseTime(2025, 12, 1)]);
  await nextMonth.click();
  await expect(period).toHaveText('2026年1月');
  await expect(nextMonth).toBeDisabled();
  expect(requests.at(-1)).toEqual(['monthly', baseTime(2026, 1, 1)]);

  await page.getByRole('button', { name: '年', exact: true }).click();
  await expect(period).toHaveText('2026年');
  const nextYear = range.getByRole('button', { name: '下一年', exact: true });
  await expect(nextYear).toBeDisabled();
  await range.getByRole('button', { name: '上一年', exact: true }).click();
  await expect(period).toHaveText('2025年');
  expect(requests.at(-1)).toEqual(['annually', baseTime(2025, 1, 1)]);
  await nextYear.click();
  await expect(period).toHaveText('2026年');
  await expect(nextYear).toBeDisabled();
  expect(requests.at(-1)).toEqual(['annually', baseTime(2026, 1, 1)]);

  await page.getByRole('button', { name: '累计', exact: true }).click();
  await expect(range).toHaveCount(0);
  expect(requests.at(-1)).toEqual(['overall', '0']);
});

const monthlyReadTimes = Object.fromEntries(Array.from({ length: 25 }, (_, index) => [
  Date.UTC(2026, 10, index + 1) / 1000 - 8 * 3600,
  (index === 24 ? 250 : index === 6 ? 2 : 36) * 60,
]));
const rank = [
  { book: { bookId: '9223372036854775807', title: '模拟阅读排行第一本' }, readTime: 15000 },
  { book: { bookId: '9223372036854775806', title: '模拟阅读排行第二本' }, readTime: 2160 },
];

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`微信读书月趋势整数提示与卡片间距 ${width} ${theme}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await page.clock.setFixedTime(new Date('2026-11-25T10:00:00Z'));
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'weread-chart-fixture'));
    const firstStats = { totalReadTime: 3600, readTimes: {}, readLongest: rank.slice(0, 1) };
    const monthStats = { totalReadTime: 7200, readTimes: monthlyReadTimes, readLongest: [...rank, { readTime: 120 }] };
    let releaseMonth;
    const monthResponse = new Promise(resolve => { releaseMonth = resolve; });
    apiMock({
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/weread/connection': ok({ connected: true }),
      'POST /api/weread/sync': ok({
        shelf: { books: [] }, notebooks: { books: [] },
        stats: firstStats, lastSyncTime: '2026-11-25',
      }),
      'GET /api/weread/stats': async request => {
        expect(new URL(request.url()).searchParams.get('mode')).toBe('monthly');
        await monthResponse;
        return ok(monthStats);
      },
    });
    await page.goto('/#/pages/records/weread');
    const chart = page.getByRole('figure', { name: '阅读时长趋势' });
    const monthButton = page.getByRole('button', { name: '月', exact: true });
    await expect(chart).toContainText('1小时');
    const initialBox = await stableBox(chart);
    await monthButton.click();
    try {
      await expect(chart.getByRole('status', { name: '正在更新阅读统计' })).toBeVisible();
      await expect(chart).toContainText('1小时');
      await expect(chart.locator('.chart-x-label').first()).toHaveText('11/23');
      expect((await chart.boundingBox()).height).toBeCloseTo(initialBox.height, 0);
    } finally {
      releaseMonth();
    }
    await expect(monthButton).toHaveAttribute('aria-pressed', 'true');
    await expect(chart).toContainText('2小时');
    const extremes = chart.locator('.chart-extreme-label');
    const ranking = page.locator('.card').filter({ hasText: '阅读最多的书' });
    await expect(extremes).toHaveText(['250', '2']);
    await expect(chart.locator('.chart-x-label').first()).toHaveText('11/1');
    await expect(ranking.getByText('模拟阅读排行第二本')).toBeVisible();
    await expect(ranking.locator('.rank-row').last()).toContainText('未知书籍');
    await expect(ranking.locator('.rank-row').last().locator('.cover-placeholder')).toBeVisible();
    const chartBox = await stableBox(chart);
    const rankingBox = await ranking.boundingBox();
    if (width >= 768) {
      expect(rankingBox.y).toBeCloseTo(chartBox.y, 0);
      expect(rankingBox.x - (chartBox.x + chartBox.width)).toBeCloseTo(section, 0);
    } else {
      expect(rankingBox.y - (chartBox.y + chartBox.height)).toBeCloseTo(section, 0);
    }

    const canvas = chart.locator('.aio-chart-canvas');
    const canvasBox = await canvas.boundingBox();
    await canvas.click({ position: { x: canvasBox.width - 12, y: canvasBox.height / 2 } });
    const tooltip = chart.getByRole('tooltip');
    await expect(tooltip).toHaveText('250分钟');
    const tipBox = await tooltip.boundingBox();
    expect(tipBox.y + tipBox.height).toBeLessThanOrEqual((await extremes.first().boundingBox()).y);
    expect((await chart.boundingBox()).height).toBeCloseTo(chartBox.height, 0);
    await chart.getByRole('slider').press('ArrowLeft');
    await expect(tooltip).toHaveText('36分钟');

    fs.mkdirSync('artifacts/weread-chart-review', { recursive: true });
    await page.screenshot({ path: `artifacts/weread-chart-review/mobile-month-${width}-${theme}.png` });
  });
}

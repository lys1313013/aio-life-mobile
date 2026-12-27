const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const fs = require('node:fs');
const { detail, section, controlMin, fieldLabel } = require('../../src/styles/spacing.json');
const { roles } = require('../../src/styles/typography.json');

const minutes = [3, 6, 8, 8, 0, 9, 26];
const ok = data => ({ json: { code: 0, message: null, data } });
const menuFixtures = {
  'GET /api/auth/secondary-lock/menus': ok([]),
  'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
};

async function waitForBars(chart) {
  // 逐柱延迟入场期间，连续两次测量可能都处于 scaleY(0)。
  await chart.evaluate(root => Promise.all(
    root.getAnimations({ subtree: true }).filter(animation => animation.animationName?.startsWith('bar-grow'))
      .map(animation => animation.finished),
  ));
}

async function expectTipAbove(chart, bar) {
  const plot = await chart.getByRole('group', { name: '各时段阅读时长' }).boundingBox();
  const column = await bar.boundingBox();
  // 量实际绘制背景的文字，避免把全宽的定位层当成提示框。
  const tip = await stableBox(chart.locator('.weread-stats-tip-text'));
  const centered = column.x + (column.width - tip.width) / 2;
  expect(tip.x).toBeCloseTo(Math.max(plot.x, Math.min(centered, plot.x + plot.width - tip.width)), 0);
  expect(tip.y).toBeCloseTo(Math.max(plot.y, column.y - tip.height - fieldLabel), 0);
  const pointer = chart.locator('.weread-stats-tip-arrow');
  await expect(pointer).toBeInViewport({ ratio: 1 });
  const arrow = await pointer.boundingBox();
  expect(arrow.x + arrow.width / 2).toBeCloseTo(column.x + column.width / 2, 0);
}

test('微信读书累计时长提示跟随柱顶，首尾贴边且不越界', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'weread-chart-fixture'));
  const amounts = [45, 0, 30, 0, 60, 1032, 0, 22, 3804];
  const readTimes = Object.fromEntries(amounts.map((value, i) => [Date.UTC(2018 + i, 0, 1) / 1000 - 8 * 3600, value * 60]));
  apiMock({
    ...menuFixtures,
    'GET /api/weread/connection': ok({ connected: true }),
    'POST /api/weread/sync': ok({
      shelf: { books: [] }, notebooks: { books: [] },
      stats: { readTimes, totalReadTime: amounts.reduce((sum, value) => sum + value, 0) * 60, readDays: 174 },
    }),
  });
  await page.goto('/#/pages/records/weread?mode=overall');
  const chart = page.getByRole('figure', { name: '阅读时长分布' });
  await expect(chart.getByRole('button')).toHaveCount(amounts.length);
  await waitForBars(chart);
  const initial = await stableBox(chart);
  for (const [year, time] of [[2026, '63 小时 24 分'], [2023, '17 小时 12 分'], [2018, '45 分钟']]) {
    const bar = chart.getByRole('button', { name: year + '年，' + time }).locator('.weread-stats-bar');
    await bar.click();
    await expect(chart.getByRole('status')).toHaveText(year + '年 · ' + time);
    await chart.screenshot({ path: info.outputPath('overall-' + year + '.png') });
    await expectTipAbove(chart, bar);
    expect((await chart.boundingBox()).height).toBeCloseTo(initial.height, 0);
  }
  await chart.getByRole('button', { name: '2018年，45 分钟' }).click();
  await expect(chart.getByRole('status')).toHaveCount(0);
});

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
      ...menuFixtures,
      'GET /api/weread/connection': ok({ connected: true }),
      'POST /api/weread/sync': async request => {
        syncMode = new URL(request.url()).searchParams.get('mode');
        await syncResponse;
        return ok({
          shelf: { books: [] }, notebooks: { books: [] },
          stats: { readTimes, totalReadTime: 3600, readDays: 6, dayAverageReadTime: 600, readStat: [{ stat: '读完', counts: 3 }] },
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
      expect(metricGaps).toHaveLength(3);
      expect(metricGaps.every(gap => gap >= detail)).toBe(true);
      fs.mkdirSync('artifacts/weread-weekly-chart', { recursive: true });
      await page.screenshot({ path: `artifacts/weread-weekly-chart/${timezoneId.replace('/', '-')}-${width}-${theme}-loading.png`, animations: 'disabled' });
    } finally {
      releaseSync();
    }
    const chart = page.getByRole('figure', { name: '阅读时长分布' });
    const overview = chart.getByRole('group', { name: '阅读概览' });
    await expect(overview.locator('.stat-label')).toHaveText(['阅读时长', '阅读天数', '日均阅读']);
    await expect(overview.locator('.stat-value')).toHaveText(['1小时', '6 天', '10分钟']);
    await expect(overview.getByText('1小时', { exact: true })).toHaveCSS('font-size', roles['metric-small'].size + 'px');
    await expect(overview.getByText('1小时', { exact: true })).toHaveCSS('font-weight', String(roles['metric-small'].weight));
    await expect(overview.getByText('已读完', { exact: true })).toHaveCount(0);
    await expect(chart.locator('.weread-stats-bar')).toHaveCount(minutes.filter(Boolean).length);
    const days = chart.getByRole('button');
    await expect(days).toHaveCount(7);
    for (const [index, value] of minutes.entries()) {
      const name = `11月${mondayDay + index}日，${value ? value + ' 分钟' : '未阅读'}`;
      await expect(days.nth(index)).toHaveAccessibleName(name);
    }
    await expect(days.nth(4).locator('.weread-stats-bar')).toHaveCount(0);
    expect((await days.first().boundingBox()).height).toBeGreaterThanOrEqual(controlMin);
    expect(syncMode).toBe('weekly');
    await expect(page.getByRole('button', { name: '周', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('status', { name: /^统计周 / })).toHaveText(`11/${mondayDay} – 11/${mondayDay + 6}`);
    await expect(chart.locator('.weread-stats-label')).toHaveText(Array.from({ length: 7 }, (_, index) => `11/${mondayDay + index}`));
    await expect(chart.getByRole('status')).toHaveCount(0);
    const bar = chart.locator('.weread-stats-bar').first();
    await expect(bar).toHaveCSS('background-color', 'rgb(52, 166, 255)');
    await expect(bar).toHaveCSS('border-top-left-radius', '4px');
    await expect(bar).toHaveCSS('border-bottom-left-radius', '0px');
    await expect(page.getByText('暂无阅读排行', { exact: true })).toBeVisible();
    const chartBox = await stableBox(chart);
    expect(Math.abs(placeholderChart.y - chartBox.y)).toBeLessThanOrEqual(section);
    expect(Math.abs(placeholderChart.height - chartBox.height)).toBeLessThanOrEqual(section);
    await chart.screenshot({ path: `artifacts/weread-weekly-chart/${timezoneId.replace('/', '-')}-${width}-${theme}.png`, animations: 'disabled' });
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
    ...menuFixtures,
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
  const chart = page.getByRole('figure', { name: '阅读时长分布' });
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

  const overall = page.getByRole('button', { name: '累计', exact: true });
  await overall.click();
  await expect(range).toHaveCount(0);
  expect(requests.at(-1)).toEqual(['overall', '0']);

  const week = page.getByRole('button', { name: '周', exact: true });
  await week.press('Space');
  await expect(week).toHaveAttribute('aria-pressed', 'true');
  await expect(week).toBeFocused();
  await overall.click();
  await expect(overall).toHaveAttribute('aria-pressed', 'true');
  await expect(overall).toBeFocused();
});

const monthlyReadTimes = Object.fromEntries(Array.from({ length: 25 }, (_, index) => [
  Date.UTC(2026, 10, index + 1) / 1000 - 8 * 3600,
  (index === 24 ? 250 : index === 6 ? 2 : 36) * 60,
]));
const rank = [
  { book: { bookId: '9223372036854775807', title: '模拟阅读排行第一本' }, readTime: 15000 },
  { book: { bookId: '9223372036854775806', title: '模拟阅读排行第二本' }, readTime: 2160 },
];

test('累计排行按 ID 补全书名和专辑名，无法识别的时长不占名次', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'weread-chart-fixture'));
  const shelfId = '9223372036854775807', notebookId = '9223372036854775806';
  const cover = '/fixture-rank-cover.svg';
  await page.route('**' + cover, route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="120"><rect width="80" height="120" fill="#375770"/></svg>',
  }));
  apiMock({
    ...menuFixtures,
    'GET /api/weread/connection': ok({ connected: true }),
    'POST /api/weread/sync': request => {
      expect(new URL(request.url()).searchParams.get('mode')).toBe('overall');
      return ok({
        shelf: {
          books: [{ bookId: shelfId, title: '模拟书架藏书', cover }],
          albums: [{ albumInfo: { albumId: shelfId, name: '模拟有声专辑', cover } }],
        },
        notebooks: { books: [{ bookId: notebookId, book: { bookId: notebookId, title: '模拟笔记藏书' } }] },
        stats: {
          totalReadTime: 115500, readDays: 21, readTimes: { 1767196800: 115500 },
          readLongest: [
            { book: { bookId: 'direct', title: '模拟榜首' }, readTime: 36000 },
            { book: { bookId: shelfId, title: '  ' }, readTime: 28800 },
            { book: { bookId: notebookId }, readTime: 25200 },
            { readTime: 23700 },
            { albumInfo: { albumId: shelfId }, readTime: 1800 },
          ],
        },
      });
    },
    'GET /api/weread/stats': request => {
      expect(new URL(request.url()).searchParams.get('mode')).toBe('weekly');
      return ok({ totalReadTime: 900, readLongest: [{ readTime: 900 }] });
    },
  });
  await page.goto('/#/pages/records/weread?mode=overall');
  const ranking = page.locator('.dashboard-ranking');
  const overview = page.getByRole('group', { name: '阅读概览' });
  await expect(overview).toContainText('32小时5分');
  await expect(page.getByRole('button', { name: '2026年，32 小时 5 分', exact: true })).toBeVisible();
  await expect(ranking.locator('.rank-title')).toHaveText(['模拟榜首', '模拟书架藏书', '模拟笔记藏书', '模拟有声专辑']);
  await expect(ranking.locator('.rank-number')).toHaveText(['01', '02', '03', '04']);
  const shelfBook = ranking.getByRole('button', { name: '在微信读书打开：模拟书架藏书' });
  await expect(shelfBook.locator('.rank-cover img')).toHaveJSProperty('naturalHeight', 120);
  await expect(shelfBook).toContainText('8小时');
  const album = ranking.locator('.rank-row').filter({ hasText: '模拟有声专辑' });
  await expect(album).toContainText('30分钟');
  await expect(album).not.toHaveAttribute('role', 'button');
  await expect(album.locator('.rank-cover img')).toHaveJSProperty('naturalHeight', 120);
  await page.screenshot({ path: info.outputPath('ranking.png'), animations: 'disabled' });

  await page.getByRole('button', { name: '周', exact: true }).click();
  await expect(overview).toContainText('15分钟');
  await expect(ranking).toContainText('暂无阅读排行');
  await expect(ranking.locator('.rank-row')).toHaveCount(0);
});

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
      ...menuFixtures,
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
    const chart = page.getByRole('figure', { name: '阅读时长分布' });
    const monthButton = page.getByRole('button', { name: '月', exact: true });
    await expect(chart).toContainText('1小时');
    const initialBox = await stableBox(chart);
    const ranking = page.locator('.card').filter({ hasText: '阅读最多的书' });
    const initialRanking = await stableBox(ranking);
    await expect(chart).toContainText('暂无阅读趋势');
    await monthButton.click();
    try {
      await expect(chart.getByRole('status', { name: '正在更新阅读统计' })).toBeVisible();
      await expect(monthButton).toBeDisabled();
      await expect(page.getByRole('button', { name: '周', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(chart).toContainText('1小时');
      await expect(chart.locator('.weread-stats-label').first()).toHaveText('11/23');
      expect((await chart.boundingBox()).height).toBeCloseTo(initialBox.height, 0);
      expect((await ranking.boundingBox()).y).toBeCloseTo(initialRanking.y, 0);
    } finally {
      releaseMonth();
    }
    await expect(monthButton).toHaveAttribute('aria-pressed', 'true');
    await expect(monthButton).toBeEnabled();
    await expect(chart).toContainText('2小时');
    await expect(chart.locator('.weread-stats-bar')).toHaveCount(25);
    await expect(chart.locator('.weread-stats-label')).toHaveText(['1', '8', '15', '22', '29']);
    await expect(ranking.locator('.rank-row')).toHaveCount(2);
    await expect(ranking).not.toContainText('未知书籍');
    const secondBook = ranking.getByRole('button', { name: '在微信读书打开：模拟阅读排行第二本' });
    await expect(secondBook).toBeVisible();
    await expect(secondBook.locator('.cover-placeholder')).toBeVisible();
    const chartBox = await stableBox(chart);
    const rankingBox = await ranking.boundingBox();
    if (width >= 768) {
      expect(rankingBox.y).toBeCloseTo(chartBox.y, 0);
      expect(rankingBox.x - (chartBox.x + chartBox.width)).toBeCloseTo(section, 0);
    } else {
      expect(rankingBox.y - (chartBox.y + chartBox.height)).toBeCloseTo(section, 0);
    }

    const peakDay = chart.getByRole('button', { name: '11月25日，4 小时 10 分', exact: true });
    const peak = peakDay.locator('.weread-stats-bar');
    const short = chart.getByRole('button', { name: '11月7日，2 分钟', exact: true }).locator('.weread-stats-bar');
    await peakDay.click();
    const tooltip = chart.getByRole('status');
    await expect(tooltip).toHaveText('11月25日 · 4 小时 10 分');
    await waitForBars(chart);
    const peakBox = await stableBox(peak);
    const shortBox = await stableBox(short);
    expect(peakBox.height).toBeGreaterThan(shortBox.height);
    expect(peakBox.y + peakBox.height).toBeCloseTo(shortBox.y + shortBox.height, 0);
    const tipBox = await tooltip.boundingBox();
    expect(tipBox.y + tipBox.height).toBeLessThanOrEqual(peakBox.y);
    await expectTipAbove(chart, peak);
    expect((await chart.boundingBox()).height).toBeCloseTo(chartBox.height, 0);
    const previousDay = chart.getByRole('button', { name: '11月24日，36 分钟', exact: true });
    await previousDay.press('Enter');
    await expect(tooltip).toHaveText('11月24日 · 36 分钟');
    await expectTipAbove(chart, previousDay.locator('.weread-stats-bar'));

    fs.mkdirSync('artifacts/weread-chart-review', { recursive: true });
    await page.screenshot({ path: `artifacts/weread-chart-review/mobile-month-${width}-${theme}.png` });
  });
}

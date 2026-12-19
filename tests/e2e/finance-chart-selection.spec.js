const { selectOption } = require('./support/select-option');
const { test, expect } = require('./support/test');
const { setup } = require('./qa-domains-fixtures');
const { stableBox } = require('./support/geometry');

test.use({ hasTouch: true });

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) test(`收入图表默认展示与年份切换 ${width} ${theme}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1000 });
  await page.emulateMedia({ colorScheme: theme });
  await setup(page);
  const year = new Date().getFullYear();
  const months = [year, year - 1].flatMap(value => [3, 2, 1].map(month => ({
    year: value, month,
    detail: [
      { typeId: '81', typeName: '工资', grossAmount: (value === year ? 1000 : 100) * month },
      { typeId: '82', typeName: '奖金', grossAmount: month * 10 },
    ],
  })));
  const records = months.flatMap(row => row.detail.map(item => ({
    id: String(row.year) + row.month + item.typeId,
    incomeDate: row.year + '-0' + row.month + '-01',
    incomeTypeId: item.typeId, grossAmount: item.grossAmount,
    remark: (row.year === year ? '模拟' : '模拟去年') + '一二三'[row.month - 1] + '月' + item.typeName,
  })));
  await page.route('**/api/*/statisticsByMonth', (route) => route.fulfill({
    json: { code: 0, message: null, data: months },
  }));
  await page.route('**/api/userDictType/getByDictType?*', route => route.fulfill({
    json: { code: 0, message: null, data: { dictDetailList: [{ id: '81', dictLabel: '工资', color: '#398669' }, { id: '82', dictLabel: '奖金', color: '#d08d45' }] } },
  }));
  const queries = [];
  await page.route('**/api/income/query?*', route => {
    const params = new URL(route.request().url()).searchParams;
    const selected = params.get('year');
    queries.push([selected, params.get('page')]);
    const items = records.filter(row => !selected || row.incomeDate.startsWith(selected + '-'));
    const totalAmount = items.reduce((sum, row) => sum + row.grossAmount, 0).toFixed(2);
    return route.fulfill({ json: { code: 0, message: null, data: { items, total: items.length, totalAmount } } });
  });
  await page.goto('/#/pages/finance/income');
  await expect(page.getByRole('button', { name: '统计', exact: true })).toHaveCount(0);
  const chart = page.getByRole('figure', { name: '收入类型分布', exact: true });
  await expect(chart).toBeVisible();
  const trend = page.getByRole('figure', { name: '收入趋势', exact: true });
  const byCategory = trend.getByRole('button', { name: '分类', exact: true });
  const totalMode = trend.getByRole('button', { name: '总额', exact: true });
  await expect(totalMode).toHaveAttribute('aria-pressed', 'true');
  await expect(trend.locator('.chart-x-label')).toHaveText(['1', '2', '3']);
  await expect(trend.getByRole('slider')).toHaveAttribute('aria-valuetext', '3月 收入3,030.00元');
  await trend.screenshot({ path: `artifacts/income-charts/total-${width}-${theme}.png` });
  await byCategory.click();
  await expect(byCategory).toHaveAttribute('aria-pressed', 'true');
  await expect(trend.locator('.chart-x-label')).toHaveText(['1', '2', '3']);
  await expect(trend.getByRole('button', { name: '工资', exact: true }).locator('.chart-stack-swatch')).toHaveCSS('background-color', 'rgb(57, 134, 105)');
  await expect(trend.getByRole('slider')).toHaveAttribute('aria-valuetext', '3月 工资3,000.00元，奖金30.00元');
  await expect(page.locator('.mini-chart uni-picker')).toHaveCount(0);
  const summary = page.locator('.ledger-summary-cards');
  await expect(summary.locator('.summary-total').locator('uni-picker[aria-label="选择年份"]')).toBeVisible();
  await expect(summary.locator('.metric-label')).toHaveText(['总收入', year + '年总收入', '月均收入']);
  await expect(summary.locator('.metric-number')).toHaveText(['6,720.00', '6,060.00', '2,020.00']);
  await summary.screenshot({ path: `artifacts/income-charts/summary-${width}-${theme}.png` });
  await expect(chart.getByRole('slider')).toHaveCount(0);
  await expect(chart.locator('.distribution-total')).toHaveText('6060.00');
  await expect(chart.locator('.distribution-name')).toHaveText(['工资', '奖金']);
  await expect(chart.locator('.distribution-amount')).toHaveText(['¥6000.00', '¥60.00']);
  await expect(chart.locator('.distribution-percent')).toHaveText(['99.0%', '1.0%']);
  await expect.poll(() => chart.locator('.distribution-canvas canvas').evaluate((canvas) => {
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let painted = 0;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 0) painted++;
    return painted;
  })).toBeGreaterThan(500);
  await expect(page.getByText('收入明细', { exact: true })).toBeVisible();
  await expect(page.getByText('模拟三月工资', { exact: true })).toBeVisible();
  const details = page.locator('.filter-footer .summary');
  await expect(details).toHaveText('6 笔 · 合计 ¥6060.00');
  await expect(page.getByText('统计周期', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '查看对应记录', exact: true })).toHaveCount(0);
  require('node:fs').mkdirSync('artifacts/income-charts', { recursive: true });
  await trend.screenshot({ path: `artifacts/income-charts/stacked-${width}-${theme}.png` });
  await page.screenshot({ path: `artifacts/income-charts/${width}-${theme}.png`, fullPage: true });
  const stackedHeight = (await stableBox(trend)).height;
  const monthLabels = trend.locator('.chart-x-label').first();
  const monthsTop = (await stableBox(monthLabels)).y;
  const header = await stableBox(trend.locator('.mini-chart-header'));
  const detailTitle = page.getByText('收入明细', { exact: true });
  const detailTop = (await stableBox(detailTitle)).y;
  await totalMode.click();
  await expect(trend.getByRole('slider')).toHaveAttribute('aria-valuetext', '3月 收入3,030.00元');
  expect((await stableBox(trend)).height).toBe(stackedHeight);
  expect((await stableBox(trend.getByRole('slider'))).y).toBe(header.y + header.height);
  expect((await stableBox(monthLabels)).y).toBe(monthsTop);
  expect((await stableBox(detailTitle)).y).toBe(detailTop);
  await byCategory.click();
  await expect(trend.getByRole('slider')).toHaveAttribute('aria-valuetext', '3月 工资3,000.00元，奖金30.00元');
  expect((await stableBox(detailTitle)).y).toBe(detailTop);
  await selectOption(page, page, '选择年份', String(year - 1));
  await expect(details).toHaveText('6 笔 · 合计 ¥660.00');
  await expect(page.getByText('模拟去年三月工资', { exact: true })).toBeVisible();
  await expect(page.getByText('模拟三月工资', { exact: true })).toHaveCount(0);
  expect(queries).toEqual([[String(year), '1'], [String(year - 1), '1']]);
  await expect(summary.locator('.metric-number')).toHaveText(['6,720.00', '660.00', '220.00']);
  await expect(byCategory).toHaveAttribute('aria-pressed', 'true');
  await expect(trend.getByRole('slider')).toHaveAttribute('aria-valuetext', '3月 工资300.00元，奖金30.00元');
  await expect(chart.locator('.distribution-total')).toHaveText('660.00');
  await expect(chart.locator('.distribution-amount')).toHaveText(['¥600.00', '¥60.00']);
  await expect(chart.locator('.distribution-percent')).toHaveText(['90.9%', '9.1%']);
});

test('首页概览日历切换指标时保留年份筛选', async ({ page }) => {
  const { calendarFixture } = require('./fixtures-finance-calendar');
  await page.setViewportSize({ width: 390, height: 1000 });
  await setup(page);
  const year = Number(new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 4));
  const dates = [];
  await page.route('**/api/quick-nav/candidates*', route => route.fulfill({ json: { code: 0, data: ['/finance-management/dashboard', '/finance-management/income', '/finance-management/expense'].map(path => ({ path })) } }));
  await page.route('**/api/home/sections/finance/calendar?*', route => {
    const url = new URL(route.request().url());
    const data = calendarFixture(url, 'finance');
    dates.push(data.date);
    if (data.date === String(year - 1)) {
      Object.assign(data, { income: 1000, expense: 400, balance: 600, amount: 600 });
      Object.assign(data.buckets[0], { income: 1000, expense: 400, balance: 600, amount: 600 });
    }
    return route.fulfill({ json: { code: 0, data } });
  });
  await page.route('**/api/home/cards', route => route.fulfill({ json: { code: 0, message: null, data: [{ cardKey: 'section.finance', title: '收支', group: 'section', isEnabled: 1, sortOrder: 0 }] } }));
  await page.goto('/#/pages/home/index');
  const card = page.locator('[aria-label="收支首页卡片"]');
  await expect(card).toHaveAttribute('aria-busy', 'false');
  await card.getByRole('button', { name: '收支：月', exact: true }).click();
  await expect(card).toHaveAttribute('aria-busy', 'false');
  await expect(card.locator('.calendar-date')).toHaveText(year + '年');
  await expect(card.locator('.calendar-cell')).toHaveCount(12);
  await card.getByRole('button', { name: '上一时间段', exact: true }).click();
  await expect(card.locator('.calendar-date')).toHaveText((year - 1) + '年');
  await expect(card.locator('.calendar-amount').first()).toHaveText('600.00');
  await card.getByRole('button', { name: '查看收入', exact: true }).click();
  await expect(card.locator('.calendar-amount').first()).toHaveText('1,000.00');
  await card.getByRole('button', { name: '查看支出', exact: true }).click();
  await expect(card.locator('.calendar-amount').first()).toHaveText('400.00');
  await expect(card.locator('.calendar-date')).toHaveText((year - 1) + '年');
  expect(dates.at(-1)).toBe(String(year - 1));
});

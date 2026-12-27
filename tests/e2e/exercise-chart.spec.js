const { expectAnnouncementOnly } = require('./support/loading');
const { exerciseTypes: exerciseDirectory } = require('./support/exercise-types');
const { test, expect } = require('./support/test');
async function openFilters(page) {
  await page.getByRole('button', { name: '筛选运动记录', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
  await expect(sheet).toBeVisible();
  return sheet;
}
const { setup } = require('./qa-domains-fixtures');
const { pullDown } = require('./gestures');
test.use({ hasTouch: true });

const names = ['散步', '深蹲', '健腹轮', '正握引体向上', '蝴蝶机夹胸', '杠铃弯举', '杠铃卧推', '俯卧撑', '反握引体向上及自定义长名称'];
const values = [
  [0, 0, 2, 0, 0, 0, 0, 1, 0], [0, 0, 29, 0, 0, 0, 0, 5, 0],
  [0, 5, 13, 0, 0, 0, 0, 14, 0], [3, 3, 9, 0, 0, 0, 1, 10, 0],
  [4, 8, 11, 0, 0, 0, 0, 11, 0], [8, 1, 6, 0, 0, 0, 0, 18, 0],
  [8, 7, 6, 0, 0, 0, 0, 14, 0], [8, 4, 9, 0, 1, 0, 0, 12, 0],
  [2, 5, 7, 0, 2, 1, 0, 9, 0], [1, 1, 9, 2, 1, 1, 0, 10, 0],
  [3, 2, 7, 10, 1, 1, 1, 6, 6], [5, 1, 2, 2, 1, 1, 1, 3, 0],
];
const totals = values.map(row => String(row.reduce((sum, value) => sum + value, 0)));
const points = values.flatMap((row, month) => row.flatMap((count, type) => Array.from({ length: count }, (_, day) => ({
  exerciseTypeId: String(81 + type), exerciseDate: new Date(Date.UTC(2025, 10 + month, day + 1)).toISOString().slice(0, 10),
  exerciseCount: 50, recordCount: 2,
}))));
async function prepare(page, data = points) {
  await page.clock.setFixedTime(new Date('2026-10-20T12:00:00+08:00'));
  await setup(page);
  const state = { data, fail: false, hold: null, statisticsCalls: [] };
  await page.route('**/api/exerciseRecord/types', route => route.fulfill({ json: { code: 0, data: exerciseDirectory(
    names.map((dictLabel, index) => ({ id: String(81 + index), dictLabel, isEnabled: 1 })),
  ) } }));
  await page.route('**/api/exerciseRecord/query?*', route => route.fulfill({ json: { code: 0, data: { items: [], total: 0 } } }));
  await page.route('**/api/exerciseRecord/statistics/summary?*', async route => {
    state.statisticsCalls.push(route.request().url());
    if (state.hold) await state.hold;
    await route.fulfill({ json: state.fail ? { code: 1, message: '模拟统计失败' } : { code: 0, data: state.data } });
  });
  return state;
}
const scrollOffset = chart => chart.locator('.chart-plot-scroll .uni-scroll-view').evaluateAll(elements => Math.max(0, ...elements.map(el => el.scrollLeft)));
const monthLabels = count => Array.from({ length: count }, (_, i) => String(i + 1));
const geometry = chart => chart.evaluate(element => ({ height: element.getBoundingClientRect().height,
  next: element.nextElementSibling.getBoundingClientRect().top - element.getBoundingClientRect().top }));

async function swipeMonths(page, chart, direction) {
  const box = await chart.locator('.chart-plot-scroll').boundingBox();
  const x = box.x + box.width * (direction === 'right' ? 0.2 : 0.8), y = box.y + 90;
  const dx = direction === 'right' ? box.width * 0.6 : direction === 'left' ? -box.width * 0.6 : 0;
  const dy = direction === 'vertical' ? -90 : 0;
  const client = await page.context().newCDPSession(page);
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (const fraction of [0.1, 0.3, 0.5, 0.7, 1]) {
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * fraction, y: y + dy * fraction }] });
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await client.detach();
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`月度运动堆叠柱和图例 ${width} ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const state = await prepare(page);
    let release;
    state.hold = new Promise(resolve => { release = resolve; });
    await page.goto('/#/pages/records/exercise');
    const chart = page.getByRole('figure', { name: '每月运动次数', exact: true });
    await expect(chart.getByRole('status', { name: '正在加载图表', exact: true })).toBeVisible();
    const before = await geometry(chart);
    release(); state.hold = null;
    await expect(chart.locator('.chart-stack-total')).toHaveText(totals.slice(2));
    expect(await geometry(chart)).toEqual(before);
    await expect(chart.locator('.chart-legend-button')).toHaveCount(names.length);
    await expect(chart.locator('.chart-stack-label')).toHaveCount(0);
    await chart.scrollIntoViewIfNeeded();
    await chart.evaluate(element => element.scrollIntoView({ block: 'center' }));
    await expect(chart.locator('.chart-x-label')).toHaveText(monthLabels(10));
    await expect(chart.locator('.monthly-year')).toHaveText('2026');
    await expect(chart.locator('.chart-bar-animated')).toHaveCount(10);
    await chart.screenshot({ path: info.outputPath('stacked.png') });
    const plot = chart.getByRole('slider');
    await plot.focus(); await plot.press('ArrowLeft');
    await expect(chart.getByRole('tooltip')).toContainText('2026-09 · 合计 37次');
    await expect(chart.getByRole('tooltip').locator('.chart-category-amount')).toHaveText(
      ['10次', '7次', '6次', '6次', '3次', '2次', '1次', '1次', '1次']);
    await expect(chart.locator('.chart-stack-total')).not.toContainText(['37']);
    await chart.getByRole('button', { name: '散步', exact: true }).click();
    await expect(chart.getByRole('button', { name: '散步', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await expect(chart.locator('.chart-stack-total')).toHaveText(values.slice(2).map(row => String(row.reduce((sum, v) => sum + v, 0) - row[0])));
    await chart.getByRole('button', { name: '散步', exact: true }).click();
    await expect(chart.locator('.chart-stack-total')).toHaveText(totals.slice(2));
    // 已有数据刷新时保留柱体和下方卡片位置。
    const loaded = await geometry(chart);
    state.hold = new Promise(resolve => { release = resolve; });
    try {
      await pullDown(page, '.mobile-page-scroll');
      await expectAnnouncementOnly(page.getByRole('status', { name: '正在更新统计', exact: true }));
      await expect(chart.locator('.chart-stack-total')).toHaveText(totals.slice(2));
      expect(await geometry(chart)).toEqual(loaded);
    } finally { release(); state.hold = null; }
    await expect(page.getByRole('status', { name: '正在更新统计', exact: true })).toHaveCount(0);
    expect(await geometry(chart)).toEqual(loaded);
    await chart.evaluate(element => element.scrollIntoView({ block: 'center' }));
    const calls = state.statisticsCalls.length;
    const initialOffset = await scrollOffset(chart);
    expect(initialOffset).toBe(0);
    if (width === 390) {
      const last = await chart.locator('.chart-stack-total').last().boundingBox();
      const viewport = await chart.locator('.chart-plot-scroll').boundingBox();
      await page.touchscreen.tap(last.x + last.width / 2, viewport.y + 180);
      await expect(chart.getByRole('tooltip')).toContainText('2026-10 · 合计 16次');
    }
    await chart.getByRole('button', { name: '查看上一年' }).click();
    await expect(chart.locator('.monthly-year')).toHaveText('2025');
    await expect(chart.locator('.chart-stack-total')).toHaveText(totals.slice(0, 2));
    await expect(chart.locator('.chart-bar-animated')).toHaveCount(2);
    await expect(chart.locator('.chart-x-label')).toHaveText(monthLabels(12));
    await expect(chart.getByRole('tooltip')).toHaveCount(0);
    await expect(chart.getByRole('button', { name: '查看上一年' })).toBeDisabled();
    await chart.screenshot({ path: info.outputPath('previous-year.png') });
    if (width === 390) {
      // 十二个月超出手机一屏的十个月，滑动只改变当年可见月份。
      await expect.poll(() => scrollOffset(chart)).toBeGreaterThan(20);
      const yearOffset = await scrollOffset(chart);
      await swipeMonths(page, chart, 'right');
      await expect.poll(() => scrollOffset(chart)).toBeLessThan(yearOffset - 20);
      await chart.screenshot({ path: info.outputPath('scrolled-earlier-months.png') });
      await expect(chart.locator('.monthly-year')).toHaveText('2025');
      await expect(chart.locator('.chart-x-label')).toHaveText(monthLabels(12));
      await expect(chart.getByRole('tooltip')).toHaveCount(0);
      await swipeMonths(page, chart, 'left');
      await expect.poll(() => scrollOffset(chart)).toBeGreaterThan(20);
    }
    await chart.getByRole('button', { name: '查看下一年' }).click();
    await expect(chart.locator('.monthly-year')).toHaveText('2026');
    await expect(chart.getByRole('button', { name: '查看下一年' })).toBeDisabled();
    await expect(chart.locator('.chart-stack-total')).toHaveText(totals.slice(2));
    await swipeMonths(page, chart, 'vertical');
    await expect(chart.locator('.monthly-year')).toHaveText('2026');
    await expect(chart.getByRole('tooltip')).toHaveCount(0);
    expect(state.statisticsCalls.length).toBe(calls);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}

test('空数据与单条数据保留柱图高度，失败重试恢复且单类型可隐藏', async ({ page }) => {
  const state = await prepare(page, []);
  let release;
  state.hold = new Promise(resolve => { release = resolve; });
  await page.goto('/#/pages/records/exercise');
  const chart = page.getByRole('figure', { name: '每月运动次数', exact: true });
  await expect(chart.getByRole('status', { name: '正在加载图表', exact: true })).toBeVisible();
  const before = await geometry(chart);
  release(); state.hold = null;
  await expect(chart.getByText('暂无数据', { exact: true })).toBeVisible();
  expect(await geometry(chart)).toEqual(before);
  state.data = [points[0]];
  state.fail = true;
  // 通过筛选触发局部统计失败，重试后恢复。
  const sheet = await openFilters(page);
  await sheet.getByRole('button', { name: '运动类型', exact: true }).click();
  await page.getByRole('dialog', { name: '选择运动类型' }).getByRole('button', { name: '模拟分组 / 散步', exact: true }).click();
  await sheet.getByRole('button', { name: '确定', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('模拟统计失败');
  state.fail = false;
  await page.getByRole('button', { name: '重试', exact: true }).click();
  await expect(chart.locator('.chart-stack-total')).toHaveText(['1']);
  expect((await geometry(chart)).height).toEqual(before.height);
  await chart.locator('.chart-legend-button').click();
  await expect(chart.locator('.chart-stack-total')).toHaveCount(0);
  await chart.locator('.chart-legend-button').click();
  await expect(chart.locator('.chart-stack-total')).toHaveText(['1']);
});

test('月图切换全局筛选回到最新年份，切年不重复查询统计', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 900 });
  const state = await prepare(page);
  await page.route('**/api/exerciseRecord/statistics/summary?*', async route => {
    const url = new URL(route.request().url()), type = url.searchParams.get('exerciseTypeId');
    state.statisticsCalls.push(url.href);
    await route.fulfill({ json: { code: 0, data: type ? points.filter(point => point.exerciseTypeId === type) : points } });
  });
  await page.goto('/#/pages/records/exercise');
  const chart = page.getByRole('figure', { name: '每月运动次数', exact: true });
  await expect(chart.locator('.chart-stack-total')).toHaveText(totals.slice(2));
  await chart.getByRole('button', { name: '查看上一年' }).click();
  await expect(chart.locator('.monthly-year')).toHaveText('2025');
  const sheet = await openFilters(page);
  await sheet.getByRole('button', { name: '运动类型', exact: true }).click();
  await page.getByRole('dialog', { name: '选择运动类型' }).getByRole('button', { name: '模拟分组 / 散步', exact: true }).click();
  await sheet.getByRole('button', { name: '确定', exact: true }).click();
  await expect(chart.locator('.chart-stack-total')).toHaveText(values.slice(3).map(row => String(row[0])));
  await expect(chart.locator('.monthly-year')).toHaveText('2026');
  await expect(chart.getByRole('button', { name: '查看下一年' })).toBeDisabled();
  await expect(chart.getByRole('button', { name: '查看上一年' })).toBeDisabled();
  await expect(chart.locator('.chart-x-label')).toHaveText(monthLabels(10));
  expect(state.statisticsCalls.length).toBe(2);
});

const { selectOption } = require('./support/select-option');
const { test, expect } = require('./support/test');
const { pullDown } = require('./gestures');
const fs = require('node:fs');
const path = require('node:path');
const routes = ['/finance-management/dashboard', '/finance-management/income', '/finance-management/expense'];
const ok = data => ({ json: { code: 0, message: null, data } });
const row = (year, month, amount, typeName) => ({ year, month, detail: [{ typeId: '9223372036854775807', typeName, bookkeepingAmount: amount, grossAmount: amount }] });
const income = [row(2025, 12, 1000, '工资'), row(2026, 1, 2000, '工资'), row(2026, 2, 3000, '年度奖金与其他收入的长分类名称')];
const expense = [row(2025, 12, 400, '餐饮'), row(2026, 1, 500, '餐饮'), row(2026, 2, 300, '交通')];
function gate() { let release; const promise = new Promise(resolve => { release = resolve; }); return { promise, release }; }
async function setup(page, apiMock, { theme = 'light', empty = false, fail = false, pending = null } = {}) {
  const state = { empty, fail, pending, calls: [] };
  await page.addInitScript(theme => {
    localStorage.setItem('aio-life-mobile.access-token.v1', JSON.stringify({ type: 'string', data: 'finance-statistics-fixture' }));
    localStorage.setItem('aio-life-mobile.theme.v1', JSON.stringify({ type: 'string', data: theme }));
  }, theme);
  const statistics = kind => async request => {
    state.calls.push(new URL(request.url()).pathname);
    if (state.pending) await state.pending.promise;
    return state.fail ? { json: { code: 1, message: '模拟概览失败', data: null } } : ok(state.empty ? [] : kind === 'income' ? income : expense);
  };
  apiMock({
    'GET /api/user/info': ok({ id: 'finance-fixture', nickname: '模拟用户' }),
    'GET /api/menu/all': ok(routes.map((path, index) => ({ path, meta: { menuId: 'finance-' + index } }))),
    'GET /api/quick-nav/candidates': ok(routes.map(path => ({ path }))),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/income/statisticsByMonth': statistics('income'),
    'GET /api/expense/statisticsByMonth': statistics('expense'),
    'GET /api/income/query': ok({ items: [], total: 0, totalAmount: '0.00' }),
    'GET /api/expense/query': ok({ items: [], total: 0, totalAmount: '0.00' }),
    'GET /api/userDictType/getByDictType': ok({ dictDetailList: [] }),
    'GET /api/sysDictType/getByDictType': ok({ dictDetailList: [] }),
  });
  await page.goto('/#/pages/finance/index');
  return state;
}
for (const width of [320, 390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`财务统计概览 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const pending = gate();
    try {
      const state = await setup(page, apiMock, { theme, pending });
      const metrics = page.getByRole('region', { name: '收支汇总', exact: true });
      const year = metrics.locator('uni-picker[aria-label="年份"]');
      await expect(page.getByRole('status', { name: '正在加载总收入', exact: true })).toHaveClass(/\bsummary-skeleton\b/);
      await expect(year).toHaveAttribute('aria-disabled', 'true');
      const before = await metrics.boundingBox();
      await metrics.screenshot({ path: info.outputPath('finance-metrics-loading.png') });
      pending.release();
      await expect(page.locator('.summary-number')).toHaveText(['6,000.00', '1,200.00', '4,800.00', '80.0']);
      await expect(year).toHaveAttribute('aria-disabled', 'false');
      await expect(year.locator('.form-field-picker-value')).toHaveText('全部年份');
      expect((await year.boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect(Math.abs((await metrics.boundingBox()).height - before.height)).toBeLessThanOrEqual(2);
      await expect(page.getByRole('figure', { name: '年度收支趋势', exact: true })).toBeVisible();
      await expect(page.getByRole('figure', { name: '累计结余趋势', exact: true })).toBeAttached();
      await expect(page.getByRole('figure', { name: '收入构成', exact: true })).toContainText('年度奖金与其他收入的长分类名称');
      await expect(page.getByRole('figure', { name: '支出构成', exact: true })).toContainText('餐饮');
      await expect(page.getByRole('figure', { name: '每年结余占比', exact: true })).toContainText('2025');
      await expect(page.getByRole('region', { name: '年度明细', exact: true })).toContainText('4,200.00');
      await expect(page.locator('[aria-label="收支首页卡片"]')).toHaveCount(0);
      const folder = path.resolve('artifacts/finance-overview'); fs.mkdirSync(folder, { recursive: true });
      await page.screenshot({ path: path.join(folder, `statistics-${width}-${theme}.png`), fullPage: true });
      const annualComparison = page.getByRole('figure', { name: '年度收支对比', exact: true });
      await expect(annualComparison.locator('.mini-chart-values, .chart-selected-label')).toHaveCount(0);
      await expect(annualComparison.locator('.chart-extreme-label')).toHaveText(['1000', '5000', '400', '800', '600', '4200']);
      await expect(annualComparison.locator('.chart-bar-animated')).toHaveCount(6);
      const annualTip = annualComparison.getByRole('tooltip');
      await annualComparison.getByRole('slider').press('ArrowLeft');
      await expect(annualTip.locator('.chart-category-total')).toHaveText('2025');
      await expect(annualTip.locator('.chart-category-row')).toHaveText(['收入 1,000.00元', '支出 400.00元', '结余 600.00元']);
      await annualComparison.getByRole('slider').press('ArrowRight');
      await expect(annualTip.locator('.chart-category-total')).toHaveText('2026');
      await expect(annualTip.locator('.chart-category-row')).toHaveText(['收入 5,000.00元', '支出 800.00元', '结余 4,200.00元']);
      await annualComparison.getByRole('button', { name: '结余', exact: true }).click();
      await expect(annualTip).toHaveCount(0);
      await expect(annualComparison.locator('.chart-extreme-label')).toHaveText(['1000', '5000', '400', '800']);
      await annualComparison.getByRole('slider').press('ArrowRight');
      await expect(annualTip.locator('.chart-category-row')).toHaveText(['收入 5,000.00元', '支出 800.00元']);
      await annualComparison.getByRole('button', { name: '结余率', exact: true }).click();
      const annualRate = page.getByRole('figure', { name: '年度结余率', exact: true });
      await expect(annualRate.locator('.chart-extreme-label')).toHaveText(['60.0%', '84.0%']);
      await expect(annualRate.locator('.mini-chart-values, .chart-selected-label, .chart-unit')).toHaveCount(0);
      await expect(annualRate.locator('.chart-bar-animated')).toHaveCount(2);
      await annualRate.getByRole('slider').press('ArrowLeft');
      await expect(annualRate.getByRole('tooltip')).toHaveText('60.0%');
      await expect(annualRate.locator('.chart-extreme-label')).toHaveText(['84.0%']);
      await annualRate.getByRole('slider').press('Escape');
      await expect(annualRate.locator('.chart-extreme-label')).toHaveText(['60.0%', '84.0%']);
      await selectOption(page, metrics, '年份', '2026');
      await expect(page.locator('.summary-number')).toHaveText(['5,000.00', '800.00', '4,200.00', '84.0']);
      await expect(page.getByRole('figure', { name: '月度收支趋势', exact: true })).toBeVisible();
      const monthlyRate = page.getByRole('figure', { name: '月度结余率', exact: true });
      await expect(monthlyRate.locator('.chart-extreme-label')).toHaveText(['75.0%', '90.0%']);
      await expect(monthlyRate.locator('.mini-chart-values, .chart-selected-label')).toHaveCount(0);
      await monthlyRate.getByRole('button', { name: '收支', exact: true }).click();
      const monthlyComparison = page.getByRole('figure', { name: '月度收支对比', exact: true });
      await expect(monthlyComparison.locator('.mini-chart-values, .chart-selected-label')).toHaveCount(0);
      await expect(monthlyComparison.locator('.chart-x-label')).toHaveText(['01', '02']);
      await expect(monthlyComparison.locator('.chart-extreme-label')).toHaveText(['2000', '3000', '500', '300', '1500', '2700']);
      const monthlyPlot = monthlyComparison.getByRole('slider');
      const box = await monthlyPlot.boundingBox();
      await monthlyPlot.click({ position: { x: box.width * 0.75, y: box.height / 2 } });
      const monthlyTip = monthlyComparison.getByRole('tooltip');
      await expect(monthlyTip.locator('.chart-category-total')).toHaveText('2026-02');
      await expect(monthlyTip.locator('.chart-category-row')).toHaveText(['收入 3,000.00元', '支出 300.00元', '结余 2,700.00元']);
      await monthlyPlot.press('Escape');
      const detail = page.getByRole('region', { name: '月度明细', exact: true });
      await detail.scrollIntoViewIfNeeded();
      await expect(detail).toContainText('2026-02');
      await detail.getByRole('button', { name: '2026-02累计结余' }).click();
      await expect(detail).toContainText('所选范围累计结余');
      await page.screenshot({ path: path.join(folder, `statistics-detail-${width}-${theme}.png`), fullPage: true });
      expect(await page.locator('.ui-page-body').evaluate(el => el.scrollWidth > el.clientWidth + 1)).toBe(false);
      await selectOption(page, metrics, '年份', '全部年份');
      await expect(metrics.locator('.summary-number')).toHaveText(['6,000.00', '1,200.00', '4,800.00', '80.0']);
      await expect(page.getByRole('region', { name: '年度明细', exact: true })).toBeVisible();
      expect(state.calls.sort()).toEqual(['/api/expense/statisticsByMonth', '/api/income/statisticsByMonth']);
    } finally { pending.release(); }
  });
}
test('概览失败重试、空态刷新和已有统计刷新保持内容', async ({ page, apiMock }) => {
  const state = await setup(page, apiMock, { fail: true, empty: true });
  await expect(page.getByText('模拟概览失败', { exact: true })).toBeVisible();
  state.fail = false;
  await page.getByRole('button', { name: '重试', exact: true }).click();
  await expect(page.getByText('暂无收支记录', { exact: true })).toBeVisible();
  await expect(page.locator('uni-picker[aria-label="年份"]')).toHaveCount(0);
  const pending = gate(); state.pending = pending;
  try {
    await pullDown(page, '.mobile-page-scroll');
    await expect(page.getByRole('status', { name: '正在更新内容', exact: true })).toBeVisible();
    await expect(page.getByText('暂无收支记录', { exact: true })).toBeVisible();
    state.empty = false; pending.release();
    await expect(page.locator('.summary-number').first()).toHaveText('6,000.00');
    state.pending = gate();
    const before = await page.locator('.metrics').boundingBox();
    await pullDown(page, '.mobile-page-scroll');
    await expect(page.getByRole('status', { name: '正在更新内容', exact: true })).toBeVisible();
    await expect(page.locator('.summary-number').first()).toHaveText('6,000.00');
    expect((await page.locator('.metrics').boundingBox()).height).toBe(before.height);
    state.fail = true; state.pending.release();
    await expect(page.getByRole('alert', { name: '更新失败：模拟概览失败' })).toBeVisible();
    await expect(page.locator('.summary-number').first()).toHaveText('6,000.00');
    state.fail = false; state.pending = null;
    await page.getByRole('button', { name: '重试', exact: true }).click();
    await expect(page.locator('.page-state')).toHaveAttribute('aria-busy', 'false');
    await expect(page.getByRole('alert')).toHaveCount(0);
  } finally { pending.release(); state.pending?.release(); }
});
for (const [kind, label] of [['income', '收入'], ['expense', '支出']]) {
  test(`概览不显示记一笔，可进入${label}页新增记录`, async ({ page, apiMock }) => {
    await setup(page, apiMock);
    await expect(page.locator('.summary-number').first()).toHaveText('6,000.00');
    const actions = page.locator('.finance-actions');
    await expect(actions.getByRole('button')).toHaveCount(2);
    await actions.getByRole('button', { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/pages/finance/${kind}$`));
    await page.getByRole('button', { name: '新增', exact: true }).click();
    await expect(kind === 'expense' ? page.getByRole('region', { name: '新增支出', exact: true }) : page.getByRole('dialog', { name: '编辑收入', exact: true })).toBeVisible();
  });
}

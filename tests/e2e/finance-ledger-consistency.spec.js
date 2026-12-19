const { test, expect } = require('./support/test');
const { setup } = require('./qa-domains-fixtures');
const { pullDown } = require('./gestures');

async function ledger(page, kind, count) {
  await setup(page, test.info().project.use.baseURL);
  const state = { rows: Array.from({ length: count }, (_, i) => ({
    id: String(i + 1), bookkeepingAmount: 1, grossAmount: 1, transactionAmount: 1, expenseTypeId: '81', incomeTypeId: '81', payTypeId: '82',
    expenseTime: '2026-10-01 12:00:00', incomeDate: '2026-10-01', remark: `模拟账单${i + 1}`,
  })), requests: [], failStats: false };
  const amountKey = kind === 'income' ? 'grossAmount' : 'bookkeepingAmount';
  const totalAmount = () => state.rows.reduce((sum, row) => sum + Number(row[amountKey]), 0);
  await page.route(`**/api/${kind}/**`, async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/query')) {
      const current = Number(url.searchParams.get('page'));
      const pageSize = Number(url.searchParams.get('pageSize'));
      expect(pageSize).toBe(50);
      state.requests.push(current);
      return route.fulfill({ json: { code: 0, message: null, data: {
        items: state.rows.slice((current - 1) * pageSize, current * pageSize),
        total: state.rows.length,
        totalAmount: totalAmount().toFixed(2),
      } } });
    }
    if (/statisticsBy/.test(url.pathname)) {
      if (state.failStats) return route.fulfill({ json: { code: 1, message: '模拟统计失败，可单独重试' } });
      return route.fulfill({ json: { code: 0, data: [{ year: new Date().getFullYear(), month: 10, detail: [
        { typeId: '81', typeName: '餐饮', [amountKey]: totalAmount() },
      ] }] } });
    }
    if (route.request().method() === 'DELETE') {
      state.rows = state.rows.filter(x => x.id !== url.pathname.split('/').at(-1));
      return route.fulfill({ json: { code: 0, data: true } });
    }
    if (route.request().method() === 'PUT') {
      const payload = route.request().postDataJSON();
      Object.assign(state.rows.find(x => x.id === url.pathname.split('/').at(-1)), payload);
      return route.fulfill({ json: { code: 0, data: true } });
    }
    return route.fallback();
  });
  await page.goto(`/#/pages/finance/${kind}`);
  await expect(page.locator(`.${kind}-row`)).toHaveCount(Math.min(count, 50));
  return state;
}
for (const kind of ['expense', 'income']) test(`${kind} 删除首屏后真实滚动加载不漏账单`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  const state = await ledger(page, kind, 101);
  await page.locator('.ledger-body').first().click();
  const editor = kind === 'expense' ? page.getByRole('region', { name: '编辑支出', exact: true }) : page.getByRole('dialog', { name: '编辑收入', exact: true });
  await editor.getByRole('button', { name: kind === 'expense' ? '删除支出' : '删除收入', exact: true }).click();
  await page.getByRole('button', { name: '确定', exact: true }).click();
  await expect(editor).toHaveCount(0);
  await expect(page.getByText('100 笔 · 合计 ¥100.00', { exact: true })).toBeVisible();
  await expect(page.locator(`.${kind}-row`)).toHaveCount(50);
  await page.locator('.mobile-page-scroll').hover();
  await page.mouse.wheel(0, 100000);
  await expect(page.locator(`.${kind}-row`)).toHaveCount(100);
  const summaries = await page.locator('.ledger-summary').allTextContents();
  expect(summaries).toContain('模拟账单51');
  expect(new Set(summaries).size).toBe(100);
  expect(state.requests).toEqual([1, 1, 2]);
  await expect(page.getByText('100 笔 · 合计 ¥100.00', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '统计', exact: true })).toHaveCount(0);
  await expect(page.locator('.summary-total .metric-number')).toHaveText('100.00');
});
test('保存及下拉刷新同步统计，统计失败保留内容且可以独立重试', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  const state = await ledger(page, 'income', 1);
  await expect(page.getByRole('button', { name: '统计', exact: true })).toHaveCount(0);
  await expect(page.locator('.summary-total .metric-number')).toHaveText('1.00');
  await page.locator('.ledger-body').first().click();
  const dialog = page.getByRole('dialog', { name: '编辑收入', exact: true });
  await dialog.getByRole('spinbutton', { name: '金额', exact: true }).fill('200');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.summary-total .metric-number')).toHaveText('200.00');
  state.rows.push({ ...state.rows[0], id: 'external', bookkeepingAmount: 40, grossAmount: 40, remark: '模拟外部新增' });
  state.failStats = true;
  await pullDown(page, '.mobile-page-scroll');
  await expect(page.locator('.income-row')).toHaveCount(2);
  await expect(page.locator('.statistics-panel').getByRole('alert').first()).toHaveAccessibleName(/模拟统计失败/);
  await expect(page.locator('.summary-total .metric-number')).toHaveText('200.00');
  state.failStats = false;
  await page.locator('.statistics-panel').getByRole('alert').first().getByRole('button', { name: '重试', exact: true }).click();
  await expect(page.locator('.summary-total .metric-number')).toHaveText('240.00');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

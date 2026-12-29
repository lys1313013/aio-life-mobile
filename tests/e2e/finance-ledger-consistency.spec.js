const { test, expect } = require('./support/test');
const { setup } = require('./qa-domains-fixtures');
const { pullDown } = require('./gestures');

async function ledger(page, kind, count) {
  await setup(page, test.info().project.use.baseURL);
  const state = { rows: Array.from({ length: count }, (_, i) => ({
    id: String(i + 1), bookkeepingAmount: 1, grossAmount: 1, transactionAmount: 1, expenseTypeId: '81', incomeTypeId: '81', payTypeId: '82',
    expenseDate: '2026-10-01', expenseTime: '12:00:00', incomeDate: '2026-10-01', remark: `模拟账单${i + 1}`,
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

for (const kind of ['expense', 'income']) test(kind + ' 长列表回收前后保留跨页选择与合计', async ({ page, apiMock }) => {
  const ok = data => ({ json: { code: 0, message: null, data } });
  const items = Array.from({ length: 200 }, (_, i) => ({
    id: String(i + 1), bookkeepingAmount: 1, grossAmount: 1, transactionAmount: 1,
    expenseTypeId: '81', incomeTypeId: '81', payTypeId: '82', expenseDate: '2026-10-01', expenseTime: '12:00:00',
    incomeDate: '2026-10-01', remark: '模拟账单' + (i + 1),
  }));
  const calls = [];
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'mock-bill-list'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: [] }),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/userDictType/getByDictType': request => {
      const pay = new URL(request.url()).searchParams.get('dictType') === 'pay_type';
      return ok({ dictDetailList: [{ id: pay ? '82' : '81', dictLabel: pay ? '银行卡' : '模拟分类' }] });
    },
    ['GET /api/' + kind + '/statisticsByMonth']: ok([{
      year: new Date().getFullYear(), month: 10,
      detail: [{ typeId: '81', typeName: '模拟分类', grossAmount: 200, bookkeepingAmount: 200 }],
    }]),
    ['GET /api/' + kind + '/query']: request => {
      const params = new URL(request.url()).searchParams;
      const number = Number(params.get('page'));
      expect(params.get('pageSize')).toBe('50');
      calls.push(number);
      return ok({ items: items.slice((number - 1) * 50, number * 50), total: items.length, totalAmount: '200.00' });
    },
  });
  await page.goto('/#/pages/finance/' + kind);
  const scroll = page.locator('.mobile-page-scroll');
  const record = n => scroll.locator('.ledger-body').filter({ has: page.getByText('模拟账单' + n, { exact: true }) });
  await page.getByRole('button', { name: '批量选择', exact: true }).click();
  await record(1).click();
  await expect(record(1)).toHaveAttribute('aria-pressed', 'true');
  await scroll.hover();
  for (let number = 2; number <= 4; number++) {
    await page.mouse.wheel(0, 40000);
    await expect(scroll.locator('.list-block')).toHaveCount(number * 2);
  }
  await page.mouse.wheel(0, 40000);
  await expect(record(200)).toBeInViewport();
  await expect(record(1)).toBeFocused();
  await record(200).click();
  await expect(record(1)).toHaveCount(0);
  await expect(record(200)).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.wheel(0, -40000);
  await expect(record(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(record(200)).toBeFocused();
  await expect(page.locator('.selection-summary')).toHaveText('已选 2 笔 · 合计 ¥2.00');
  if (kind === 'expense') await expect(page.locator('.day-total')).toHaveText('200 笔 · ¥200.00');
  await record(1).click();
  await expect(record(200)).toHaveCount(0);
  await expect(page.locator('.selection-summary')).toHaveText('已选 1 笔 · 合计 ¥1.00');
  expect(calls).toEqual([1, 2, 3, 4]);
});

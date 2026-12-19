const { waitForMotion } = require('./support/motion');
const { test, expect } = require('./support/test');
const { setup } = require('./qa-domains-fixtures');

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
async function openExpense(page) {
  await setup(page);
  const rows = [
    { id: '9007199254741001', bookkeepingAmount: 12, transactionAmount: 12, expenseTypeId: '81', payTypeId: '82', expenseTime: '2026-09-02 00:00:00', remark: '模拟午餐', transactionId: 'hidden-order', transactionStatus: '支付成功' },
    { id: '9007199254741002', bookkeepingAmount: 20, transactionAmount: 25, expenseTypeId: '81', payTypeId: '82', expenseTime: '2026-09-01 12:30:00', expenseDesc: '模拟食堂(99999999999999999999)', counterparty: '模拟餐饮公司', deviceName: '模拟设备' },
  ];
  const state = { rows, deleted: [], fail: true };
  await page.route('**/api/expense/query*', route => route.fulfill({ json: { code: 0, data: { items: state.rows, total: state.rows.length, totalAmount: state.rows.reduce((sum, row) => sum + row.bookkeepingAmount, 0).toFixed(2) } } }));
  await page.route('**/api/expense/900719925474100*', route => {
    state.deleted.push(route.request().url().split('/').at(-1));
    if (state.fail) return route.fulfill({ json: { code: 1, message: '模拟删除失败' } });
    state.rows = state.rows.filter(row => row.id !== state.deleted.at(-1));
    return route.fulfill({ json: { code: 0, data: true } });
  });
  await page.route('**/api/expense/deleteBatch', route => {
    expect(route.request().method()).toBe('POST');
    const { idList } = route.request().postDataJSON();
    state.deleted.push(...idList);
    state.rows = state.rows.filter(row => !idList.includes(row.id));
    return route.fulfill({ json: { code: 0, message: null, data: true } });
  });
  await page.goto('/#/pages/finance/expense');
  await expect(page.locator('.expense-row')).toHaveCount(2);
  return state;
}
async function swipe(page, index, dx, dy = 0) {
  await waitForMotion(page);
  const card = page.locator('.ledger-content').nth(index);
  await card.scrollIntoViewIfNeeded();
  const box = await card.boundingBox();
  const x = box.x + box.width * (dx < 0 ? 0.8 : 0.2), y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let n = 1; n <= 5; n++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * n / 5, y: y + dy * n / 5 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally { await cdp.detach(); }
}
test('支出列表去掉冗余信息，点击编辑，批量模式才显示选择框', async ({ page }) => {
  const state = await openExpense(page);
  await expect(page.getByRole('button', { name: '关联设备', exact: true })).toHaveCount(0);
  await expect(page.locator('.expense-row').first()).not.toContainText(/hidden-order|支付成功|交易金额/);
  await expect(page.locator('.expense-row').nth(1)).toContainText('交易金额 ¥25.00');
  await expect(page.locator('.ledger-summary')).toHaveText(['模拟午餐', '模拟餐饮公司']);
  await expect(page.locator('.expense-meta')).toHaveText(['餐饮 · 支付宝', '餐饮 · 支付宝 · 模拟食堂', '模拟设备']);
  await expect(page.locator('.expense-row').nth(1)).not.toContainText(/退|999999/);
  await expect(page.locator('.expense-day .day-heading')).toHaveText([/9月2日 周三$/, /9月1日 周二$/]);
  await expect(page.locator('.expense-day .day-total')).toHaveCount(0);
  await expect(page.locator('.expense-row .ledger-money')).toHaveText(['¥12.00', '¥20.00']);
  await expect(page.locator('.expense-row').nth(1).locator('.ledger-date').first()).toHaveText('12:30');
  await expect(page.locator('.ledger-select')).toHaveCount(0);
  await page.locator('.ledger-body').first().click();
  await expect(page.getByRole('dialog', { name: '编辑支出', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('button', { name: '批量选择', exact: true }).click();
  await expect(page.locator('.ledger-select')).toHaveCount(2);
  const select = page.getByRole('button', { name: '选择支出：模拟午餐，¥12.00', exact: true });
  await select.click();
  await expect(select).toHaveAttribute('aria-pressed', 'true');
  await expect(select).toHaveClass(/expense-checked/);
  await expect(page.getByRole('button', { name: '删除选中 1 笔', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '退出批量选择', exact: true }).click();
  await expect(page.locator('.ledger-select')).toHaveCount(0);
  await page.getByRole('button', { name: '批量选择', exact: true }).click();
  await select.click();
  await page.getByRole('button', { name: '选择支出：模拟餐饮公司，¥20.00', exact: true }).click();
  await page.getByRole('button', { name: '删除选中 2 笔', exact: true }).click();
  await page.getByRole('button', { name: '确定', exact: true }).click();
  await expect(page.locator('.expense-day')).toHaveCount(0);
  expect(state.deleted).toEqual(['9007199254741001', '9007199254741002']);
});
test('左滑不误触编辑，删除失败可重试且使用字符串 ID', async ({ page }) => {
  const state = await openExpense(page);
  await swipe(page, 0, -100);
  await expect(page.locator('.ledger-delete')).toHaveCount(1);
  await expect(page.getByRole('dialog', { name: '编辑支出', exact: true })).toHaveCount(0);
  await page.locator('.ledger-delete').getByRole('button', { name: '删除支出', exact: true }).click();
  await page.getByRole('button', { name: '确定', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('模拟删除失败');
  await expect(page.locator('.expense-row')).toHaveCount(2);
  state.fail = false;
  await page.getByRole('button', { name: '确定', exact: true }).click();
  await expect(page.locator('.expense-row')).toHaveCount(1);
  expect(state.deleted).toEqual(['9007199254741001', '9007199254741001']);
  await expect(page.locator('.filter-footer')).toContainText('1 笔 · 合计 ¥20.00');
});
test('纵向手势不展开删除；换行左滑收起上一行，右滑关闭', async ({ page }) => {
  await openExpense(page);
  await swipe(page, 0, -5, -45);
  await expect(page.locator('.ledger-delete')).toHaveCount(0);
  await swipe(page, 0, -100);
  await swipe(page, 1, -100);
  await expect(page.locator('.expense-row').first().locator('.ledger-delete')).toHaveCount(0);
  await expect(page.locator('.expense-row').nth(1).locator('.ledger-delete')).toHaveCount(1);
  await swipe(page, 1, 100);
  await expect(page.locator('.ledger-delete')).toHaveCount(0);
});

test('支出按日跨页合并，失败仅重试当前页，去重后保留负额与跨年日期', async ({ page, apiMock }) => {
  const ok = data => ({ json: { code: 0, message: null, data } });
  const requests = [];
  const rows = Array.from({ length: 50 }, (_, index) => ({
    id: String(index + 1), bookkeepingAmount: 0.1, expenseTime: '2026-11-28 09:10:00',
    expenseTypeId: '81', payTypeId: '82', counterparty: '模拟早餐店', expenseDesc: '早餐套餐',
  }));
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'ledger-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/userDictType/getByDictType': req => ok({
      dictDetailList: new URL(req.url()).searchParams.get('dictType') === 'exp_type'
        ? [{ id: '81', dictLabel: '餐饮', icon: 'mdi:food', color: '#ea7900' }]
        : [{ id: '82', dictLabel: '微信' }],
    }),
    'GET /api/expense/statisticsByMonth': ok([]),
    'GET /api/expense/query': req => {
      const current = Number(new URL(req.url()).searchParams.get('page'));
      requests.push(current);
      if (requests.length === 2) return { json: { code: 1, message: '模拟加载失败' } };
      const items = current === 1 ? rows : [
        rows[49], { ...rows[0], id: '51', bookkeepingAmount: -0.3 },
        { ...rows[0], id: '52', expenseTime: '2025-11-28 18:00:00' },
      ];
      return ok({ items, total: 52, totalAmount: '4.80' });
    },
  });
  await page.goto('/#/pages/finance/expense');
  const totals = page.locator('.expense-day .day-total');
  await expect(totals).toHaveText('已加载 50 笔 · ¥5.00');
  await expect(page.locator('.expense-badge .category-icon-image')).toHaveCount(50);
  await page.locator('.mobile-page-scroll').hover();
  await page.mouse.wheel(0, 100000);
  const retry = page.getByRole('button', { name: '重试加载', exact: true });
  await expect(retry).toBeVisible();
  await expect(totals).toHaveText('已加载 50 笔 · ¥5.00');
  await retry.click();
  await expect(totals).toHaveText(['51 笔 · ¥4.70']);
  await expect(page.locator('.expense-day').nth(1).locator('.day-total')).toHaveCount(0);
  await expect(page.locator('.expense-day').nth(1).locator('.ledger-money')).toHaveText('¥0.10');
  const currentYear = new Date().getFullYear();
  await expect(page.locator('.day-label')).toHaveText([
    (currentYear === 2026 ? '' : '2026年') + '11月28日 周六',
    (currentYear === 2025 ? '' : '2025年') + '11月28日 周五',
  ]);
  await expect(page.locator('.expense-row')).toHaveCount(52);
  await expect(page.locator('.expense-row .credit')).toHaveText('-¥0.30');
  await page.locator('.mobile-page-scroll').hover();
  await page.mouse.wheel(0, 100000);
  await expect(page.locator('.expense-row').last()).toBeInViewport({ ratio: 1 });
  expect(requests).toEqual([1, 2, 2]);
});

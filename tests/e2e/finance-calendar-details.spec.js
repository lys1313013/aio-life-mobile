const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { calendarFixture } = require('./fixtures-finance-calendar');

const ok = data => ({ json: { code: 0, message: null, data } });
const fail = message => ({ json: { code: 1, message, data: null } });
const expenses = (first, count) => Array.from({ length: count }, (_, index) => ({
  id: String(first + index), expenseDate: '2026-01-18', expenseTime: '10:30:00', bookkeepingAmount: 12 + index,
  expenseTypeId: '1', payTypeId: '2', expenseDesc: '模拟交通支出 ' + (first + index),
}));
const sumExpenses = items => items.reduce((sum, row) => sum + row.bookkeepingAmount, 0);

async function openDetails(page, apiMock, items, expense, income, theme = 'light') {
  const expenseTotal = sumExpenses(items);
  await page.addInitScript(value => {
    localStorage.setItem('aio-life-mobile.access-token.v1', JSON.stringify({ type: 'string', data: 'fixture-calendar-details' }));
    localStorage.setItem('aio-life-mobile.theme.v1', JSON.stringify({ type: 'string', data: value }));
  }, theme);
  apiMock({
    'GET /api/user/info': ok({ id: '123', nickname: '模拟用户' }),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/home/sections/finance/calendar': request => {
      const data = calendarFixture(new URL(request.url()), 'finance');
      const totals = { income: 0, expense: expenseTotal, balance: -expenseTotal, amount: -expenseTotal };
      Object.assign(data, totals);
      Object.assign(data.buckets[0], totals);
      return ok(data);
    },
    'GET /api/userDictType/getByDictType': request => ok({ dictDetailList: [
      new URL(request.url()).searchParams.get('dictType') === 'pay_type'
        ? { id: '2', dictLabel: '模拟支付' } : { id: '1', dictLabel: '出行' },
    ] }),
    'GET /api/expense/query': expense,
    ...(income ? { 'GET /api/income/query': income } : {}),
  });
  await page.goto('/#/pages/finance/calendar-details?kind=finance&granularity=month&date=2026&bucket=2026-01-01&initialKind=expense');
  return page.getByRole('region', { name: '收支明细', exact: true });
}

for (const width of [390, 820, 1440]) for (const theme of ['light', 'dark']) {
  test(`收支明细首屏重试、切换保留旧记录及空态 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    const initial = Promise.withResolvers(), income = Promise.withResolvers();
    const items = expenses(1, 7);
    items[0].expenseTime = '00:00:00';
    delete items[1].expenseTime;
    items[1].remark = '模拟出行备注，先乘地铁到火车站，再换乘公交到目的地，费用包含两段车程和行李寄存。';
    let attempts = 0;
    try {
      const details = await openDetails(page, apiMock, items, () => {
        attempts++;
        if (attempts === 1) return initial.promise;
        if (attempts === 2) return ok({ items, total: items.length });
        if (attempts === 3) return fail('模拟类型切换失败');
        return ok({ items: [{ ...items[0], bookkeepingAmount: sumExpenses(items) }], total: 1 });
      }, () => income.promise, theme);
      const list = details.locator('.details-list');
      const rows = details.getByRole('button', { name: /^编辑支出：/ });
      await expect(details.getByRole('status', { name: '正在加载收支明细' })).toBeVisible();
      const placeholder = await stableBox(list);
      await page.screenshot({ path: info.outputPath('initial.png') });
      initial.resolve(fail('模拟首屏加载失败'));
      await expect(details.getByRole('alert')).toContainText('模拟首屏加载失败');
      await expect(details).not.toContainText('正在加载所选时段');
      expect(await stableBox(list)).toEqual(placeholder);
      await expect(details.getByRole('button', { name: '重试加载', exact: true })).toHaveCount(0);
      await page.screenshot({ path: info.outputPath('initial-error.png') });
      await details.getByRole('button', { name: '重试', exact: true }).click();
      await expect(rows).toHaveCount(items.length);
      await expect(rows.nth(0).locator('.details-metadata')).toContainText('2026-01-18 00:00');
      await expect(rows.nth(1).locator('.details-metadata')).toContainText('2026-01-18');
      await expect(rows.nth(1).locator('.details-metadata')).not.toContainText('00:00');
      const loaded = await stableBox(list);
      expect(loaded.y).toBeCloseTo(placeholder.y, 0);
      expect(await list.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: info.outputPath('loaded.png') });
      await details.getByRole('button', { name: '收入明细', exact: true }).click();
      await expect(details.getByRole('status', { name: '正在加载收入明细' })).toBeVisible();
      await expect(rows.first()).toBeDisabled();
      expect(await stableBox(list)).toEqual(loaded);
      await page.screenshot({ path: info.outputPath('switching.png') });
      income.resolve(ok({ items: [], total: 0 }));
      const emptyMessage = details.getByText('暂无收入记录', { exact: true });
      await expect(emptyMessage).toBeInViewport();
      await expect(details.locator('.details-total')).toHaveText('0.00');
      await expect(rows).toHaveCount(0);
      const empty = await stableBox(list);
      await page.screenshot({ path: info.outputPath('empty.png') });
      await details.getByRole('button', { name: '支出明细', exact: true }).click();
      await expect(details.getByRole('alert')).toContainText('模拟类型切换失败');
      await expect(emptyMessage).toBeInViewport();
      expect(await stableBox(list)).toEqual(empty);
      const text = await stableBox(emptyMessage);
      expect((await stableBox(details.getByRole('alert'))).y).toBeGreaterThanOrEqual(text.y + text.height);
      const retry = details.getByRole('button', { name: '重试加载明细', exact: true });
      await expect(retry).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: info.outputPath('switch-error.png') });
      await retry.click();
      await expect(rows).toHaveCount(1);
      expect((await stableBox(list)).y).toBeCloseTo(placeholder.y, 0);
      expect(attempts).toBe(4);
    } finally {
      initial.resolve(fail('模拟首屏加载失败'));
      income.resolve(ok({ items: [], total: 0 }));
    }
  });
}

test('收支明细未知总数短页继续，触底失败仅手动重试，空页停止', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const calls = [], pending = Promise.withResolvers(), items = expenses(1, 22);
  try {
    const details = await openDetails(page, apiMock, items, request => {
      const query = new URL(request.url()).searchParams;
      const number = Number(query.get('page'));
      calls.push([number, Number(query.get('pageSize'))]);
      if (number === 1) return ok({ items: items.slice(0, 14), total: null });
      if (number === 2) return calls.length === 2 ? fail('模拟第二页失败') : pending.promise;
      return ok({ items: [], total: null });
    });
    const rows = details.getByRole('button', { name: /^编辑支出：/ });
    const scroll = page.locator('.mobile-page-scroll .uni-scroll-view[style]').first();
    async function wheel(toBottom) {
      await scroll.hover();
      const end = await scroll.evaluate(el => el.scrollHeight - el.clientHeight);
      await page.mouse.wheel(0, toBottom ? 10000 : -10000);
      await expect.poll(() => scroll.evaluate(el => el.scrollTop)).toBe(toBottom ? end : 0);
      await stableBox(rows.first());
    }
    await expect(rows).toHaveCount(14);
    await stableBox(details.locator('.details-list'));
    await wheel(true);
    await expect(details.getByRole('alert')).toContainText('模拟第二页失败');
    await expect(rows).toHaveCount(14);
    await wheel(false); await wheel(true);
    expect(calls).toEqual([[1, 20], [2, 20]]);
    await page.screenshot({ path: info.outputPath('more-error.png') });
    await details.getByRole('button', { name: '重试加载', exact: true }).click();
    await expect(details.getByRole('status', { name: '正在加载更多' })).toBeVisible();
    await wheel(false); await wheel(true);
    expect(calls).toEqual([[1, 20], [2, 20], [2, 20]]);
    pending.resolve(ok({ items: [{ ...items[0], expenseDesc: '已更新' }, ...items.slice(14)], total: null }));
    await expect(rows).toHaveCount(22);
    await expect(rows.first()).toContainText('已更新');
    await wheel(false); await wheel(true);
    await expect.poll(() => calls.length).toBe(4);
    await expect(details.locator('.details-list')).toHaveAttribute('aria-busy', 'false');
    await wheel(false); await wheel(true);
    expect(calls).toEqual([[1, 20], [2, 20], [2, 20], [3, 20]]);
    await expect(rows.last()).toContainText('模拟交通支出 22');
  } finally {
    pending.resolve(ok({ items: [], total: null }));
  }
});

test('收支明细非空短页不足一屏时自动续载到空页', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 820, height: 960 });
  const calls = [], items = expenses(1, 2);
  const details = await openDetails(page, apiMock, items, request => {
    const number = Number(new URL(request.url()).searchParams.get('page'));
    calls.push(number);
    return ok({ items: items.slice(number - 1, number), total: null });
  });
  await expect(details.getByRole('button', { name: /^编辑支出：/ })).toHaveCount(2);
  await expect.poll(() => calls).toEqual([1, 2, 3]);
  await expect(details.locator('.details-list')).toHaveAttribute('aria-busy', 'false');
  expect(calls).toEqual([1, 2, 3]);
});

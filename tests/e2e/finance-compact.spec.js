const { selectOption } = require('./support/select-option');
const { test, expect } = require('./support/test');
const { start, picker } = require('./qa-domains-ui');
const { pullDown } = require('./gestures');
const { waitForMotion } = require('./support/motion');
const { stableBox } = require('./support/geometry');

function filterButton(page, kind) {
  return page.getByRole('button', { name: kind === 'expense' ? '筛选支出' : '筛选收入', exact: true });
}
const filterSheet = page => page.getByRole('dialog', { name: '筛选', exact: true });

async function checkIncomeSwipe(page, screenshot) {
  const row = page.locator('.income-row').first();
  await row.scrollIntoViewIfNeeded();
  await waitForMotion(page);
  const box = await row.boundingBox();
  const nextRow = page.locator('.income-row').nth(1);
  const nextBox = await nextRow.boundingBox();
  const money = row.locator('.ledger-money');
  const moneyStart = await money.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const touch = await page.context().newCDPSession(page);
  try {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 32, y }] });
    const trigger = row.locator('.ledger-delete [role="button"]');
    await expect(trigger).toBeVisible();
    await expect(trigger).toBeDisabled();
    await expect(trigger).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    const firstPosition = await trigger.boundingBox();
    const firstMoney = await money.boundingBox();
    expect(firstMoney.x).toBeCloseTo(moneyStart.x - 32, 0);
    // 继续左滑再反向拖回：图标与金额之间的距离不变，整行和邻行停在原位。
    for (const distance of [48, 36]) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - distance, y }] });
      await expect.poll(async () => (await money.boundingBox()).x).toBeCloseTo(moneyStart.x - distance, 0);
      expect((await trigger.boundingBox()).x).toBeCloseTo(firstPosition.x - (distance - 32), 0);
      expect(await row.boundingBox()).toEqual(box);
      expect(await nextRow.boundingBox()).toEqual(nextBox);
    }
    await row.screenshot({ path: screenshot + '-drag.png' });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await waitForMotion(page);
    // 跨出内容层边缘的图标必须实际可见、可命中，避免自动点击滚动容器后才露出按钮。
    expect(await trigger.evaluate(button => {
      const icon = button.querySelector('.category-icon').getBoundingClientRect();
      return button.contains(document.elementFromPoint(icon.x + icon.width / 2, icon.y + icon.height / 2));
    })).toBe(true);
    await row.screenshot({ path: screenshot + '-open.png' });
    await row.getByRole('button', { name: '删除收入', exact: true }).click();
    const confirm = page.getByRole('dialog', { name: '删除收入', exact: true });
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: '取消', exact: true }).click();
    // 退出动画先隐藏无障碍节点，实际卸载后再测行内操作，避免把仍在缩放的弹窗按钮算进去。
    await expect(row.locator('[role="dialog"]')).toHaveCount(0);
  } finally {
    await touch.detach();
  }
}

test('支出筛选放在导入右侧，确定后提交并保留条件', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 900 });
  const state = await start(page, 'finance/expense');
  const filters = filterButton(page, 'expense');
  const importBox = await page.getByRole('button', { name: '导入账单', exact: true }).boundingBox();
  expect(importBox.x + importBox.width).toBeLessThanOrEqual((await filters.boundingBox()).x);
  const sheet = filterSheet(page);
  const year = sheet.locator('uni-picker[aria-label="年份"] .form-field-picker-value');
  const currentYear = String(new Date().getFullYear());
  await filters.click();
  await expect(year).toContainText(currentYear);
  // 同一帧比较两栏，避免入场动画在两次跨进程取坐标之间移动弹层。
  const rowOffset = await sheet.evaluate(element => {
    const top = label => element.querySelector('[aria-label="' + label + '"]').getBoundingClientRect().top;
    return Math.abs(top('年份') - top('类型'));
  });
  expect(rowOffset).toBeLessThanOrEqual(1);
  await selectOption(page, sheet, '年份', '全部年份');
  await sheet.getByRole('textbox', { name: '备注' }).fill('模拟交通');
  await sheet.getByRole('button', { name: '关闭筛选' }).click();
  await expect(sheet).toBeHidden();
  await filters.click();
  await expect(year).toContainText(currentYear);
  await expect(sheet.getByRole('textbox', { name: '备注' })).toHaveValue('');
  await selectOption(page, sheet, '年份', '2026');
  await sheet.getByRole('textbox', { name: '备注' }).fill('模拟交通');
  const [request] = await Promise.all([
    page.waitForRequest(request => new URL(request.url()).pathname === '/api/expense/query'),
    sheet.getByRole('button', { name: '确定', exact: true }).click(),
  ]);
  const query = new URL(request.url());
  expect(query.searchParams.get('year')).toBe('2026');
  expect(query.searchParams.get('remark')).toBe('模拟交通');
  await expect(sheet).toBeHidden();
  await expect(page.locator('uni-picker[aria-label="选择年份"] .form-field-picker-value')).toContainText('2026');
  await expect(filters).toHaveAccessibleDescription('1 项条件');
  await filters.click();
  await expect(year).toContainText('2026');
  await expect(sheet.getByRole('textbox', { name: '备注' })).toHaveValue('模拟交通');
  expect(state.calls).toEqual([]);
});

test('收入多选按所选金额合计，取消后恢复编辑，不提供批量删除', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ colorScheme: 'dark' });
  const ok = data => ({ json: { code: 0, message: null, data } });
  const items = [
    { id: '9007199254740992', grossAmount: 1200.10, incomeDate: '2026-10-02', remark: '模拟工资' },
    { id: '9007199254740993', grossAmount: 0.20, incomeDate: '2026-10-01', remark: '模拟利息' },
  ];
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'income-selection-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/userDictType/getByDictType': ok({ dictDetailList: [] }),
    'GET /api/income/statisticsByMonth': ok([]),
    'GET /api/income/query': ok({ items, total: 2, totalAmount: '1200.30' }),
  });
  await page.goto('/#/pages/finance/income');
  const multi = page.getByRole('button', { name: '批量选择', exact: true });
  const summary = page.locator('.filter-footer .summary');
  await expect(multi).toHaveText('多选');
  const target = await stableBox(multi);
  expect(target.height).toBeGreaterThanOrEqual(44);
  expect(target.width).toBeGreaterThanOrEqual(44);
  await multi.click();
  const salary = page.getByRole('button', { name: '选择收入：模拟工资，¥1200.10', exact: true });
  await salary.click();
  await expect(salary).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '选择收入：模拟利息，¥0.20', exact: true }).click();
  await expect(summary).toHaveText('已选 2 笔 · 合计 ¥1,200.30');
  await expect(page.getByRole('button', { name: /删除选中/ })).toHaveCount(0);
  await salary.click();
  await expect(summary).toHaveText('已选 1 笔 · 合计 ¥0.20');
  await page.getByRole('button', { name: '退出批量选择', exact: true }).click();
  await expect(summary).toHaveText('2 笔 · 合计 ¥1200.30');
  await expect(page.getByRole('button', { name: '编辑收入：模拟工资，¥1200.10', exact: true })).toBeVisible();
});

for (const width of [390, 768, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`财务多行金额与备注 ${width} ${theme}`, async ({ page }) => {
      test.setTimeout(60000);
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: theme });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      for (const kind of ['income', 'expense']) {
        const state = await start(page, 'finance/' + kind);
        const currentYear = new Date().getFullYear();
        const records = [8.5, 1299, 12345678.9].map((amount, index) => ({
          id: '922337203685477580' + index,
          bookkeepingAmount: amount, grossAmount: amount,
          transactionAmount: amount,
          incomeTypeId: '81',
          expenseTypeId: '81',
          payTypeId: '82',
          incomeDate: `${index === 2 ? currentYear - 1 : currentYear}-10-0${3 - index}`,
          expenseDate: `2026-10-0${3 - index}`, expenseTime: '12:30:00',
          remark: [
            '模拟早餐',
            '模拟家庭日常采购及交通报销记录',
            '模拟年度项目收入或家庭支出结算，备注较长时应省略显示，不挤压金额，也不产生横向滚动。',
          ][index],
          counterparty: kind === 'expense' ? '模拟商店与家庭日常服务中心' : '',
          transactionId: kind === 'expense' ? 'mock-transaction-20261002-000000000' + index : '',
          transactionStatus: kind === 'expense' ? '模拟已完成' : '',
        }));
        await page.route(`**/api/${kind}/query**`, (route) => {
          const year = new URL(route.request().url()).searchParams.get('year');
          const items = kind === 'income' && year ? records.filter(row => row.incomeDate.startsWith(year + '-')) : records;
          return route.fulfill({ json: { code: 0, message: null, data: { items, total: items.length, totalAmount: items.reduce((sum, row) => sum + row[kind === 'income' ? 'grossAmount' : 'bookkeepingAmount'], 0).toFixed(2) } } });
        });
        await pullDown(page, '.mobile-page-scroll');
        if (kind === 'income') {
          await expect(page.locator('.ledger-row')).toHaveCount(2);
          await filterButton(page, kind).click();
          const sheet = filterSheet(page);
          await expect(sheet.locator('uni-picker[aria-label="年份"] .form-field-picker-value')).toContainText(String(currentYear));
          await selectOption(page, sheet, '年份', '全部年份');
          const [allRequest] = await Promise.all([
            page.waitForRequest(request => new URL(request.url()).pathname === '/api/income/query'),
            sheet.getByRole('button', { name: '确定', exact: true }).click(),
          ]);
          expect(new URL(allRequest.url()).searchParams.has('year')).toBe(false);
        }
        await expect(page.locator('.ledger-row')).toHaveCount(3);
        await expect(page.getByRole('button', { name: '关联设备', exact: true })).toHaveCount(0);
        await expect(page.locator('.ledger-money').last()).toHaveText(kind === 'expense' ? '¥12,345,678.90' : '¥12345678.90');
        await page.locator('.ledger-row').first().evaluate(element => element.scrollIntoView({ block: 'center' }));
        const directory = require('node:path').resolve('artifacts/finance-compact');
        require('node:fs').mkdirSync(directory, { recursive: true });
        await page.screenshot({ path: `${directory}/${kind}-${width}-${theme}-records.png` });
        if (kind === 'income') await checkIncomeSwipe(page, `${directory}/income-${width}-${theme}-swipe`);
        await page.locator('.ledger-row').last().scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${directory}/${kind}-${width}-${theme}-last-record.png` });
        const geometry = await page.locator('.ledger-row').evaluateAll((elements) => elements.map((element) => {
          const box = element.getBoundingClientRect();
          const money = element.querySelector('.ledger-money');
          return {
            left: box.left,
            right: box.right,
            moneyFits: money.scrollWidth <= money.clientWidth,
            actions: [...element.querySelectorAll('[role="button"]')].map((button) => {
              const buttonBox = button.getBoundingClientRect();
              return { width: buttonBox.width, height: buttonBox.height };
            }),
          };
        }));
        for (const row of geometry) {
          expect(row.left).toBeGreaterThanOrEqual(0);
          expect(row.right).toBeLessThanOrEqual(width);
          expect(row.moneyFits).toBe(true);
          for (const action of row.actions) {
            expect(action.width).toBeGreaterThanOrEqual(44);
            expect(action.height).toBeGreaterThanOrEqual(44);
          }
        }
        // 末条记录处仍能从公共悬浮入口新增，录入期间隐藏入口。
        const add = page.getByRole('button', { name: '新增', exact: true });
        await expect(add).toBeVisible();
        await expect(page.locator('.ledger-toolbar').getByRole('button', { name: '新增', exact: true })).toHaveCount(0);
        await add.click();
        const editor = kind === 'expense' ? page.getByRole('region', { name: '新增支出', exact: true }) : page.getByRole('dialog', { name: '编辑收入', exact: true });
        await expect(editor).toBeVisible();
        await expect(add).toBeHidden();
        await page.screenshot({ path: `${directory}/${kind}-${width}-${theme}-create.png` });
        await editor.getByRole('button', { name: '取消', exact: true }).click();
        await expect(add).toBeVisible();
        if (kind === 'income') {
          const sheet = filterSheet(page);
          const filter = filterButton(page, kind);
          await filter.click();
          await expect(sheet.locator('uni-picker[aria-label="年份"] .form-field-picker-value')).toContainText('全部年份');
          await sheet.getByRole('button', { name: '重置', exact: true }).click();
          await expect(sheet.locator('uni-picker[aria-label="年份"] .form-field-picker-value')).toContainText(String(currentYear));
          await page.screenshot({ path: `${directory}/${kind}-${width}-${theme}-filter.png` });
          const [annualRequest] = await Promise.all([
            page.waitForRequest(request => new URL(request.url()).pathname === '/api/income/query'),
            sheet.getByRole('button', { name: '确定', exact: true }).click(),
          ]);
          expect(new URL(annualRequest.url()).searchParams.get('year')).toBe(String(currentYear));
          await expect(page.locator('.ledger-row')).toHaveCount(2);
        }
        expect(state.calls).toEqual([]);
      }
      expect(errors).toEqual([]);
    });
  }
}

for (const kind of ['income', 'expense']) {
  test(`收支明细按全部结果合计并在分页前排序 ${kind}`, async ({ page, apiMock }) => {
    const ok = data => ({ json: { code: 0, message: null, data } });
    const records = Array.from({ length: 51 }, (_, index) => ({
      id: String(index + 1), grossAmount: index + 1, bookkeepingAmount: index + 1,
      incomeDate: '2026-10-01', expenseDate: '2026-10-01', expenseTime: '00:00:00', remark: '模拟账目',
    }));
    const requests = [];
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'ledger-fixture'));
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
      'GET /api/userDictType/getByDictType': ok({ dictDetailList: [] }),
      ['GET /api/' + kind + '/statisticsByMonth']: ok([]),
      ['GET /api/' + kind + '/query']: request => {
        const params = Object.fromEntries(new URL(request.url()).searchParams);
        requests.push(params);
        const ordered = params.sort === 'AMOUNT_DESC' ? records.slice().reverse() : records;
        const start = (Number(params.page) - 1) * Number(params.pageSize);
        return ok({ items: ordered.slice(start, start + Number(params.pageSize)), total: 51, totalAmount: '1326.00' });
      },
    });
    await page.goto('/#/pages/finance/' + kind);
    const amounts = page.locator('.ledger-money');
    const summary = page.locator('.filter-footer .summary');
    await expect(amounts).toHaveCount(50);
    await expect(summary).toHaveText('51 笔 · 合计 ¥1326.00');
    await filterButton(page, kind).click();
    await picker(page, '排序', '金额降序');
    await filterSheet(page).getByRole('button', { name: '确定', exact: true }).click();
    await expect(amounts.first()).toHaveText('¥51.00');
    if (kind === 'expense') {
      await expect(page.locator('.expense-day .day-heading')).toHaveCount(0);
      await expect(page.locator('.expense-row').first().locator('.ledger-date')).toHaveText('2026-10-01 00:00');
    }
    expect(requests.at(-1)).toMatchObject({ page: '1', sort: 'AMOUNT_DESC' });
    await page.locator('.mobile-page-scroll').hover();
    await page.mouse.wheel(0, 100000);
    await expect(amounts).toHaveCount(51);
    await expect(amounts.last()).toHaveText('¥1.00');
    expect(requests.at(-1)).toMatchObject({ page: '2', sort: 'AMOUNT_DESC' });
    await expect(summary).toHaveText('51 笔 · 合计 ¥1326.00');
  });
}

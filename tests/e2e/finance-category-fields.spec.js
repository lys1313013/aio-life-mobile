const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');
const { stableBox } = require('./support/geometry');

const ok = data => ({ json: { code: 0, message: null, data } });
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const dialog = (page, name) => page.getByRole('dialog', { name, exact: true });
const choices = (label, prefix) => [
  { id: prefix + '1', dictLabel: label, icon: 'lucide:car', color: '#df7031' },
  { id: prefix + '2', dictLabel: label, icon: 'lucide:credit-card', color: '#27915f' },
  { id: prefix + '3', dictLabel: '其他', color: '#8064bb' },
];

async function openLedger(page, apiMock, kind) {
  const expense = kind === 'expense';
  const types = choices(expense ? '模拟交通' : '模拟工资', '922337203685477570');
  const payments = choices('模拟银行卡', '922337203685477580');
  const typeKey = kind + 'TypeId';
  const records = types.map(({ id }, index) => ({
    id: String(index + 1), [typeKey]: id, remark: '模拟账目 ' + (index + 1),
    ...(expense ? {
      bookkeepingAmount: 18, expenseDate: '2026-01-12', expenseTime: '10:20:00', payTypeId: payments[index].id,
      expenseDesc: '模拟公共交通出行 ' + (index + 1), counterparty: '模拟交通公司',
    } : { grossAmount: 18, incomeDate: '2026-01-12' }),
  }));
  const queries = [], writes = [];
  // 编辑时正好 10 项，筛选时加上“全部类型”共 11 项。
  const typeOptions = [...types, ...Array.from({ length: 7 }, (_, i) => ({ id: String(100 + i), dictLabel: '模拟类型' + i }))];
  const dictionaries = expense ? { exp_type: typeOptions, pay_type: payments } : { income_type: typeOptions };
  await page.addInitScript(() => {
    localStorage.setItem('aio-life-mobile.access-token.v1', JSON.stringify({ type: 'string', data: 'fixture-finance-fields' }));
  });
  apiMock({
    'GET /api/user/info': ok({ id: '12', nickname: '模拟用户' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/userDictType/getByDictType': request => {
      const dictDetailList = dictionaries[new URL(request.url()).searchParams.get('dictType')];
      expect(dictDetailList).toBeDefined();
      return ok({ dictDetailList });
    },
    ['GET /api/' + kind + '/statisticsByMonth']: ok([{
      year: new Date().getFullYear(), month: 1, detail: types.map(type => ({
        typeId: type.id, typeName: type.dictLabel, [expense ? 'bookkeepingAmount' : 'grossAmount']: 18,
      })),
    }]),
    ['GET /api/' + kind + '/query']: request => {
      const query = Object.fromEntries(new URL(request.url()).searchParams);
      queries.push(query);
      const items = records.filter(row => (!query[typeKey] || query[typeKey] === row[typeKey])
        && (!query.payTypeId || query.payTypeId === row.payTypeId));
      return ok({ items, total: items.length, totalAmount: (items.length * 18).toFixed(2) });
    },
    [expense ? 'PUT /api/expense' : 'PUT /api/income/1']: request => {
      const payload = request.postDataJSON();
      writes.push(payload);
      Object.assign(records[0], payload);
      return ok(true);
    },
  });
  await page.goto('/#/pages/finance/' + kind);
  await expect(page.locator('.ledger-money')).toHaveCount(records.length);
  return { types, payments, typeKey, queries, writes };
}

test('支出筛选限制整层高度，滚动到最后一项时标题和操作栏留在原位', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const { queries } = await openLedger(page, apiMock, 'expense');
  await button(page, '筛选支出').click();
  const sheet = dialog(page, '筛选');
  const close = button(sheet, '关闭筛选');
  const reset = button(sheet, '重置');
  const apply = button(sheet, '确定');
  const description = sheet.getByRole('textbox', { name: '交易描述', exact: true });
  await expect(close).toBeInViewport({ ratio: 1 });
  await waitForMotion(page);
  const panel = await stableBox(sheet);
  expect(panel.height).toBe(512);
  expect(panel.y + panel.height).toBeCloseTo(640, 0);
  const payment = await stableBox(button(sheet, '支付方式'));
  const sort = await stableBox(sheet.locator('uni-picker[aria-label="排序"] .form-field-picker-input'));
  expect(payment.y).toBeCloseTo(sort.y, 0);
  expect(payment.width).toBeCloseTo(sort.width, 0);
  const controls = [close, reset, apply];
  const before = await Promise.all(controls.map(control => stableBox(control)));
  await expect(description).not.toBeInViewport();
  await sheet.locator('.modal-scroll').hover();
  await page.mouse.wheel(0, 640);
  await expect(description).toBeInViewport({ ratio: 1 });
  for (const [index, control] of controls.entries()) {
    await expect(control).toBeInViewport({ ratio: 1 });
    expect((await stableBox(control)).y).toBeCloseTo(before[index].y, 0);
  }
  await description.fill('模拟公共交通');
  await page.setViewportSize({ width: 768, height: 1024 });
  const expanded = await stableBox(sheet);
  expect(expanded.height).toBeLessThanOrEqual(768);
  expect(expanded.y + expanded.height).toBeCloseTo(1024, 0);
  const body = await stableBox(sheet.locator('.modal-content'));
  expect((await stableBox(sheet.locator('.modal-scroll'))).height).toBeCloseTo(body.height, 0);
  await expect(description).toHaveValue('模拟公共交通');
  await apply.click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => queries.at(-1)?.expenseDesc).toBe('模拟公共交通');
});

for (const kind of ['expense', 'income']) {
  const title = kind === 'expense' ? '支出' : '收入';
  test(`${title}筛选和编辑按 ID 区分同名项，取消不应用草稿`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { types, payments, typeKey, queries, writes } = await openLedger(page, apiMock, kind);
    const fields = [{ label: '类型', options: types }];
    if (kind === 'expense') fields.push({ label: '支付方式', options: payments });
    const chosen = { [typeKey]: types[1].id, ...(kind === 'expense' ? { payTypeId: payments[1].id } : {}) };
    const sheet = dialog(page, '筛选'), editor = kind === 'expense' ? page.getByRole('region', { name: /^(新增|编辑)支出$/ }) : dialog(page, '编辑收入');
    const edit = page.getByRole('button', { name: new RegExp('^编辑' + title + '：') }).first();
    const filters = button(page, '筛选' + title);
    async function shot(name) {
      await waitForMotion(page);
      await page.screenshot({ path: info.outputPath(name + '.png') });
    }
    async function select(scope, field, previous, next) {
      const trigger = button(scope, field.label);
      const selectedIcon = trigger.locator(':scope > .category-icon .category-icon-image img');
      await expect(selectedIcon).toHaveCount(previous === -1 ? 0 : 1);
      await trigger.click();
      const picker = dialog(page, '选择' + field.label);
      const duplicate = button(picker, field.options[0].dictLabel);
      await expect(duplicate).toHaveCount(2);
      for (const index of [0, 1]) {
        await expect(duplicate.nth(index)).toHaveAttribute('aria-pressed', String(index === previous));
      }
      const plain = button(picker, '其他');
      await expect(plain).toHaveText('其他');
      await expect(plain.locator('.category-icon, .initial')).toHaveCount(0);
      if (next === null) {
        if (previous === 1) await shot('selected-' + field.label);
        await button(picker, '关闭').click();
      } else if (next === -1) {
        await button(picker, '全部' + field.label).click();
        await expect(selectedIcon).toHaveCount(0);
      } else {
        const search = picker.getByRole('textbox', { name: '搜索' + field.label });
        if (scope === sheet && field.label === '类型') {
          await search.fill(field.options[0].dictLabel);
          await expect(button(picker, '其他')).toHaveCount(0);
          await expect(search).toBeVisible();
        } else {
          await expect(search).toHaveCount(0);
        }
        await expect(duplicate.nth(next).locator('.category-icon-image')).toBeVisible();
        const expected = await duplicate.nth(next).locator('.category-icon-image img').getAttribute('src');
        await duplicate.nth(next).click();
        await expect(selectedIcon).toHaveAttribute('src', expected);
      }
      await expect(picker).toHaveCount(0);
    }

    await filters.click();
    for (const field of fields) await select(sheet, field, -1, 1);
    await shot('draft');
    await button(sheet, '关闭筛选').click();
    await filters.click();
    for (const field of fields) {
      await expect(button(sheet, field.label)).toContainText('全部' + field.label);
      await select(sheet, field, -1, 1);
    }
    expect(queries).toHaveLength(1);
    await button(sheet, '确定').click();
    await expect(page.locator('.ledger-money')).toHaveCount(1);
    expect(queries[1]).toMatchObject(chosen);
    await filters.click();
    for (const field of fields) await select(sheet, field, 1, -1);
    await button(sheet, '确定').click();
    await expect(page.locator('.ledger-money')).toHaveCount(3);
    expect(queries[2]).not.toHaveProperty(typeKey);
    expect(queries[2]).not.toHaveProperty('payTypeId');

    await button(page, '新增').click();
    for (const field of fields) {
      await expect(button(editor, field.label)).toContainText('请选择');
      await select(editor, field, -1, null);
    }
    await button(editor, '取消').click();
    await edit.click();
    for (const field of fields) await select(editor, field, 0, 1);
    await button(editor, '取消').click();
    expect(writes).toHaveLength(0);
    await edit.click();
    await shot('editor');
    for (const field of fields) {
      await select(editor, field, 0, 1);
      await select(editor, field, 1, null);
    }
    await button(editor, '保存').click();
    await expect(editor).toHaveCount(0);
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject(chosen);
  });
}

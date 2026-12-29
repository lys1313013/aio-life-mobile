const { selectCalendarDate } = require('./calendar');
const { waitForMotion } = require('./support/motion');
const { stableBox } = require('./support/geometry');
const { test, expect } = require('./support/test');
const { selectBillFile, billDictionaries, expectSingleRefundPreview } = require('./support/finance-import');

const ok = data => ({ json: { code: 0, message: null, data } });
const button = (scope, name) => scope.getByRole('button', { name, exact: true });

async function setup(page, apiMock, handlers) {
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'refund-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/userDictType/getByDictType': request => ok({
      dictDetailList: billDictionaries[new URL(request.url()).searchParams.get('dictType')],
    }),
    ...handlers,
  });
}

test('支出类型和支付方式回显图标，改选纯文字支付方式后不保留图标', async ({ page, apiMock }) => {
  const row = { id: '701', expenseDate: '2026-10-01', expenseTime: '09:00:00', bookkeepingAmount: 30, expenseTypeId: '81', payTypeId: '99' };
  await setup(page, apiMock, {
    'GET /api/userDictType/getByDictType': request => ok({
      dictDetailList: new URL(request.url()).searchParams.get('dictType') === 'pay_type'
        ? [{ id: '99', dictLabel: '支付宝', icon: 'ant-design:alipay-outlined', color: '#1677ff' },
          { id: '98', dictLabel: '微信', color: '#07c160' }, { id: '97', dictLabel: '现金', icon: 'missing:example' }]
        : billDictionaries.exp_type,
    }),
    'GET /api/expense/query': ok({ items: [row], total: 1, totalAmount: '30.00' }),
    'GET /api/expense/statisticsByMonth': ok([]),
  });
  await page.goto('/#/pages/finance/expense');
  const paymentIcon = page.locator('.expense-meta .category-icon-image img');
  await expect(paymentIcon).toBeVisible();
  const alipay = await paymentIcon.getAttribute('src');
  await page.getByRole('button', { name: /^编辑支出：/ }).click();
  const editor = page.getByRole('region', { name: '编辑支出', exact: true });
  const type = button(editor, '类型');
  const icon = type.locator('.category-icon-image img');
  await expect(type).toHaveText('餐饮美食');
  await expect(icon).toHaveAttribute('src', /^data:image\/svg/);
  const payment = button(editor, '支付方式');
  await expect(payment).toHaveText('支付宝');
  await expect(payment.locator(':scope > .category-icon .category-icon-image img')).toHaveAttribute('src', alipay);
  await payment.click();
  const methods = page.getByRole('dialog', { name: '选择支付方式' });
  await expect(button(methods, '支付宝').locator('.category-icon-image img')).toHaveAttribute('src', alipay);
  await expect(button(methods, '微信')).toHaveText('微信');
  await expect(button(methods, '现金').locator('.category-icon')).toHaveCount(0);
  await button(methods, '微信').click();
  await expect(payment).toHaveText('微信');
  await expect(payment.locator(':scope > .category-icon')).toHaveCount(0);
  await type.click();
  const picker = page.getByRole('dialog', { name: '选择类型' });
  const transport = button(picker, '交通出行');
  const expected = await transport.locator('.category-icon-image img').getAttribute('src');
  await transport.click();
  await expect(type).toHaveText('交通出行');
  await expect(icon).toHaveAttribute('src', expected);
});

test('支出更多可填写、回显和清空退款及交易信息，连续录入清除上一笔数据', async ({ page, apiMock }) => {
  const writes = [];
  const visibility = state => page.evaluate(value => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value === 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
  const details = {
    counterparty: '模拟餐厅', expenseDesc: '模拟套餐', counterpartyAcct: '000123',
    transactionId: '0009007199254741099', merchantOrderNo: '00123-A', transactionStatus: '交易成功',
  };
  const labels = {
    transactionStatus: '交易状态', counterparty: '交易对方', counterpartyAcct: '对方账号',
    transactionId: '交易单号', merchantOrderNo: '商家订单号', expenseDesc: '商品说明',
  };
  const row = { id: '9007199254741099', expenseDate: '2026-10-01', expenseTime: '09:00:00', remark: '模拟午餐',
    ...details,
    transactionAmount: 30, bookkeepingAmount: 30, expenseTypeId: '81', payTypeId: '99' };
  await setup(page, apiMock, {
    'GET /api/expense/query': () => ok({ items: [row], total: 1, totalAmount: row.bookkeepingAmount.toFixed(2) }),
    'GET /api/expense/statisticsByMonth': ok([]),
    'PUT /api/expense': request => {
      const data = request.postDataJSON();
      Object.assign(row, data);
      writes.push(data);
      return ok(true);
    },
    'POST /api/expense': async request => {
      writes.push(request.postDataJSON());
      await visibility('hidden');
      return ok(true);
    },
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/pages/finance/expense');
  const editor = page.getByRole('region', { name: /^(新增|编辑)支出$/ });
  const field = name => editor.getByRole('spinbutton', { name, exact: true });
  const textField = name => editor.getByRole('textbox', { name, exact: true });
  const refund = field('退款金额'), booked = field('记账金额');
  const edit = page.getByRole('button', { name: /^编辑支出：/ }).first();
  await edit.click();
  await expect(refund).toHaveCount(0);
  await expect(textField('交易对方')).toHaveCount(0);
  await button(editor, '更多').click();
  for (const [key, label] of Object.entries(labels)) await expect(textField(label)).toHaveValue(details[key]);
  for (const [left, right] of [
    [refund, textField('交易状态')],
    [textField('交易对方'), textField('对方账号')],
    [textField('交易单号'), textField('商家订单号')],
  ]) {
    const [a, b] = await Promise.all([stableBox(left), stableBox(right)]);
    expect(a.y).toBeCloseTo(b.y, 0);
    expect(a.x + a.width).toBeLessThan(b.x);
  }
  expect((await stableBox(textField('商品说明'))).width).toBeGreaterThan((await stableBox(refund)).width);
  await textField('交易对方').fill('模拟新餐厅');
  await textField('交易单号').fill('');
  await refund.fill('30.01');
  await button(editor, '保存').click();
  await expect(editor.getByRole('alert')).toContainText('退款金额不能超过交易金额');
  expect(writes).toHaveLength(0);
  await refund.fill('30');
  await expect(booked).toHaveValue('0');
  await refund.fill('12.25');
  await expect(booked).toHaveValue('17.75');
  await button(editor, '更多').click();
  await button(editor, '保存').click();
  await expect(editor).toHaveCount(0);
  expect(writes[0]).toMatchObject({ id: row.id, refundAmount: 12.25, bookkeepingAmount: 17.75, counterparty: '模拟新餐厅', transactionId: null });
  expect(writes[0]).not.toHaveProperty('counterpartyAcct');
  await expect(edit).toContainText('模拟新餐厅');
  await expect(page.locator('.ledger-money')).toHaveText('¥17.75');
  await edit.click();
  await button(editor, '更多').click();
  await expect(refund).toHaveValue('12.25');
  await expect(textField('交易单号')).toHaveValue('');
  await expect(textField('对方账号')).toHaveValue(details.counterpartyAcct);
  await refund.fill('');
  await expect(booked).toHaveValue('30');
  await button(editor, '保存').click();
  await expect(editor).toHaveCount(0);
  expect(writes[1]).toMatchObject({ refundAmount: null, bookkeepingAmount: 30 });
  await expect(page.locator('.ledger-money')).toHaveText('¥30.00');
  await button(page, '新增').click();
  await expect(page).toHaveURL(/pages\/finance\/expense-edit$/);
  await field('交易金额').fill('10');
  await button(editor, '更多').click();
  await refund.fill('3');
  for (const [key, label] of Object.entries(labels)) await textField(label).fill(details[key]);
  await expect(booked).toHaveValue('7');
  for (const [label, option] of [['类型', '餐饮美食'], ['支付方式', '支付宝']]) {
    await button(editor, label).click();
    await button(page.getByRole('dialog', { name: '选择' + label }), option).click();
  }
  const clock = editor.locator('uni-picker[aria-label="时间"] .form-field-picker-value');
  await expect(clock).toHaveText('选填');
  await clock.click();
  await page.locator('.uni-picker-action-confirm:visible').click();
  await expect(clock).toHaveText(/^\d{2}:\d{2}$/);
  const enteredTime = (await clock.innerText()).trim();
  const date = (await button(editor, '日期').innerText()).trim();
  await editor.getByLabel('连续录入', { exact: true }).click();
  const saved = page.waitForResponse(res => res.url().endsWith('/api/expense') && res.request().method() === 'POST');
  await button(editor, '保存').click();
  await (await saved).finished();
  await visibility('visible');
  await expect(booked).toHaveValue('');
  expect(writes).toHaveLength(3);
  expect(writes[2]).toMatchObject({ expenseDate: date, expenseTime: enteredTime + ':00' });
  await expect(clock).toHaveText('选填');
  await expect(button(editor, '日期')).toHaveText(date);
  await button(editor, '更多').click();
  await expect(refund).toHaveValue('');
  for (const label of Object.values(labels)) await expect(textField(label)).toHaveValue('');
  expect(writes[2]).toMatchObject({ refundAmount: 3, bookkeepingAmount: 7, ...details });
});

test('直接新增支出时字典失败可重试，保存失败保留草稿，重试成功后回到账本', async ({ page, apiMock }) => {
  let failOptions = true;
  const writes = [];
  await setup(page, apiMock, {
    'GET /api/userDictType/getByDictType': request => {
      const type = new URL(request.url()).searchParams.get('dictType');
      if (type === 'pay_type' && failOptions) return { json: { code: 1, message: '模拟支付方式加载失败' } };
      return ok({ dictDetailList: billDictionaries[type] });
    },
    'POST /api/expense': request => {
      writes.push(request.postDataJSON());
      return writes.length === 1 ? { json: { code: 1, message: '模拟保存失败' } } : ok(true);
    },
    'GET /api/expense/query': () => ok({ items: [{ ...writes[1], id: '901' }], total: 1, totalAmount: '12.50' }),
    'GET /api/expense/statisticsByMonth': ok([]),
  });
  await page.goto('/#/pages/finance/expense-edit');
  const editor = page.getByRole('region', { name: '新增支出', exact: true });
  await expect(editor.getByRole('alert')).toContainText('模拟支付方式加载失败');
  await expect(button(editor, '保存')).toHaveCount(0);
  failOptions = false;
  await button(editor, '重试').click();
  const amount = editor.getByRole('spinbutton', { name: '记账金额', exact: true });
  await amount.fill('12.5');
  for (const [label, option] of [['类型', '餐饮美食'], ['支付方式', '支付宝']]) {
    await button(editor, label).click();
    await button(page.getByRole('dialog', { name: '选择' + label }), option).click();
  }
  await button(editor, '保存').click();
  await expect(editor.getByRole('alert')).toContainText('模拟保存失败');
  await expect(amount).toHaveValue('12.5');
  await button(editor, '保存').click();
  await expect(page).toHaveURL(/pages\/finance\/expense$/);
  await expect(page.locator('.ledger-money')).toHaveText('¥12.50');
  expect(writes).toHaveLength(2);
  expect(writes[1]).toEqual(writes[0]);
  expect(writes[1].expenseDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(writes[1]).not.toHaveProperty('expenseTime');
  await expect(page.locator('.expense-row .ledger-date')).toHaveCount(0);
  expect(writes[1]).toMatchObject({ bookkeepingAmount: 12.5, expenseTypeId: '81', payTypeId: '99' });
});

test('部分退款的导入请求保留原额、退款和净额', async ({ page, apiMock }) => {
  const writes = [];
  await setup(page, apiMock, {
    'GET /api/bill-import/wechat-rules': ok([]),
    'POST /api/expense/saveBatch': request => { writes.push(request.postDataJSON()); return ok(true); },
  });
  await page.goto('/#/pages/finance/import');
  await selectBillFile(page);
  await expectSingleRefundPreview(page);
  await button(page, '确认导入').click();
  await expect(button(page, '选择文件')).toBeVisible();
  expect(writes[0][0]).toMatchObject({ expenseDate: '2026-10-01', expenseTime: '01:00:00', transactionAmount: 99, refundAmount: 72.6, bookkeepingAmount: 26.4 });
});

test('支出第二页反复取消、返回和保存保留原位，不重复查账，触底继续下一页', async ({ page, apiMock }) => {
  const rows = Array.from({ length: 105 }, (_, index) => ({
    id: String(1000 + index), expenseDate: '2026-10-01', expenseTime: '09:00:00', remark: '模拟午餐' + index,
    transactionAmount: 30, bookkeepingAmount: 30, expenseTypeId: '81', payTypeId: '99',
  }));
  const expectedRemarks = rows.map(row => row.remark);
  const pages = [], writes = [];
  let stats = 0;
  await setup(page, apiMock, {
    'GET /api/expense/query': request => {
      const index = Number(new URL(request.url()).searchParams.get('page'));
      pages.push(index);
      return ok({ items: rows.slice((index - 1) * 50, index * 50), total: rows.length, totalAmount: (rows.length * 30).toFixed(2) });
    },
    'GET /api/expense/statisticsByMonth': () => { stats++; return ok([]); },
    'POST /api/expense': request => {
      rows.unshift({ ...request.postDataJSON(), id: '2000' });
      return ok(true);
    },
    'PUT /api/expense': request => {
      const data = request.postDataJSON();
      writes.push(data);
      Object.assign(rows.find(row => row.id === data.id), data);
      return ok(true);
    },
  });
  await page.setViewportSize({ width: 390, height: 720 });
  await page.goto('/#/pages/finance/expense');
  const entries = page.locator('.ledger-body');
  await expect(entries).toHaveCount(50);
  async function scrollToBottom(row) {
    await row.hover();
    await page.mouse.wheel(0, 100000);
    await expect(row).not.toBeInViewport();
  }
  await scrollToBottom(entries.first());
  await expect(entries).toHaveCount(100);
  const entry = entries.nth(68);
  await entry.scrollIntoViewIfNeeded();
  const original = await stableBox(entry);
  const editor = page.getByRole('region', { name: '编辑支出', exact: true });
  for (const action of ['取消', '返回', '保存']) {
    await entry.click();
    const field = editor.getByRole('textbox', { name: '备注', exact: true });
    await expect(field).toHaveValue('模拟午餐68');
    await field.fill('修改备注');
    await button(editor, action).click();
    await expect(page).toHaveURL(/pages\/finance\/expense$/);
    await waitForMotion(page);
    await expect(entry).toBeInViewport();
    expect((await stableBox(entry)).y).toBeCloseTo(original.y, 0);
    await expect(entry).toContainText(action === '保存' ? '修改备注' : '模拟午餐68');
    expect(pages).toEqual([1, 2]);
    expect(stats).toBe(1);
  }
  expect(writes).toHaveLength(1);
  const scroll = page.locator('.mobile-page-scroll .uni-scroll-view[style]').first();
  const secondPageTop = await scroll.evaluate(el => el.scrollTop);
  await scrollToBottom(entry);
  await expect(page.locator('.day-total')).toHaveText('105 笔 · ¥3,150.00');
  await expect(button(page, '编辑支出：模拟午餐104，¥30.00')).toBeVisible();
  await expect(button(page, '编辑支出：模拟午餐0，¥30.00')).toHaveCount(0);
  expect(pages).toEqual([1, 2, 3]);

  // 屏外区块只保留高度。逐块滚入视口，核对完整顺序和数量，不能用当前挂载行的下标定位。
  async function expectLedgerOrder(expected) {
    const titles = [];
    for (const block of await page.locator('.expense-day .list-block').all()) {
      await block.scrollIntoViewIfNeeded();
      const summaries = block.locator('.ledger-summary');
      await expect(summaries.first()).toBeVisible();
      titles.push(...await summaries.allTextContents());
    }
    expect(titles).toEqual(expected);
  }
  expectedRemarks[68] = '修改备注';
  await expectLedgerOrder(expectedRemarks);
  const currentTop = await scroll.evaluate(el => el.scrollTop);
  await page.mouse.wheel(0, secondPageTop - currentTop);

  // 新增只返回成功标志，重新核对已读页时不得缩短列表或跳回顶部。
  const edited = entries.filter({ hasText: '修改备注' });
  await expect(edited).toBeInViewport();
  const beforeAdd = await stableBox(edited);
  await button(page, '新增').click();
  const create = page.getByRole('region', { name: '新增支出', exact: true });
  await create.getByRole('spinbutton', { name: '交易金额', exact: true }).fill('30');
  await create.getByRole('textbox', { name: '备注', exact: true }).fill('新增午餐');
  for (const [label, option] of [['类型', '餐饮美食'], ['支付方式', '支付宝']]) {
    await button(create, label).click();
    await button(page.getByRole('dialog', { name: '选择' + label }), option).click();
  }
  await button(create, '保存').click();
  await expect(page.locator('.filter-footer .summary')).toHaveText('106 笔 · 合计 ¥3180.00');
  await waitForMotion(page);
  await expect(edited).toBeInViewport();
  expect((await stableBox(edited)).y).toBeCloseTo(beforeAdd.y, 0);
  await expectLedgerOrder(['新增午餐', ...expectedRemarks]);
  expect(pages).toEqual([1, 2, 3, 1, 2, 3]);
});

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`支出只记日期，区分零点，取消、清空和补填时间 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    await page.addInitScript(mode => localStorage.setItem('aio-life-mobile.theme.v1', JSON.stringify({ type: 'string', data: mode })), theme);
    const row = { id: '9007199254741101', expenseDate: '2026-10-01', expenseTime: '00:00:00',
      bookkeepingAmount: 18, expenseTypeId: '81', payTypeId: '99', remark: '模拟早餐' };
    const writes = [];
    await setup(page, apiMock, {
      'GET /api/expense/query': () => ok({ items: [row], total: 1, totalAmount: '18.00' }),
      'GET /api/expense/statisticsByMonth': ok([]),
      'PUT /api/expense': request => {
        const body = request.postDataJSON();
        writes.push(body);
        Object.assign(row, body);
        if (body.expenseTime === null) delete row.expenseTime;
        return ok(true);
      },
    });
    await page.goto('/#/pages/finance/expense');
    const edit = page.getByRole('button', { name: /^编辑支出：模拟早餐/ });
    const editor = page.getByRole('region', { name: '编辑支出', exact: true });
    const time = editor.locator('uni-picker[aria-label="时间"]');
    const displayedTime = time.locator('.form-field-picker-value');
    const clear = button(editor, '清除时间');
    const date = button(editor, '日期');
    await expect(edit.locator('.ledger-date')).toHaveText('00:00');
    await edit.click();
    await expect(displayedTime).toHaveText('00:00');
    await expect(time).not.toHaveAttribute('aria-required', 'true');
    await waitForMotion(page);
    const [dateBox, timeBox, clearBox] = await Promise.all([stableBox(date), stableBox(time), stableBox(clear)]);
    expect(dateBox.y).toBeCloseTo(timeBox.y, 0);
    expect(timeBox.x + timeBox.width).toBeLessThanOrEqual(clearBox.x);
    expect(clearBox.width).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: info.outputPath('midnight.png') });
    await clear.click();
    await expect(displayedTime).toHaveText('选填');
    await expect(date).toHaveText('2026-10-01');
    await expect(clear).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('date-only.png') });
    await button(editor, '取消').click();
    await expect(edit.locator('.ledger-date')).toHaveText('00:00');
    expect(writes).toHaveLength(0);
    await edit.click();
    await clear.click();
    await button(editor, '保存').click();
    await expect(edit).toBeVisible();
    await expect(edit.locator('.ledger-date')).toHaveCount(0);
    await expect(edit).not.toHaveAttribute('aria-description', /00:00/);
    expect(writes[0]).toEqual({ id: row.id, expenseTime: null });
    await edit.click();
    await expect(displayedTime).toHaveText('选填');
    await time.click();
    await page.locator('.uni-picker-action-cancel:visible').click();
    await expect(displayedTime).toHaveText('选填');
    await selectCalendarDate(page, date, '2026-10-02');
    await expect(displayedTime).toHaveText('选填');
    await time.click();
    await page.locator('.uni-picker-action-confirm:visible').click();
    await expect(displayedTime).toHaveText(/^\d{2}:\d{2}$/);
    const enteredTime = (await displayedTime.innerText()).trim();
    await button(editor, '保存').click();
    await expect(edit.locator('.ledger-date')).toHaveText(enteredTime);
    await expect(page.locator('.expense-day .day-heading')).toContainText('10月2日');
    expect(writes[1]).toMatchObject({ expenseDate: '2026-10-02', expenseTime: enteredTime + ':00' });
  });
}

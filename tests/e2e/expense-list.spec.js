const { selectOption } = require('./support/select-option');
const { waitForMotion } = require('./support/motion');
const { stableBox } = require('./support/geometry');
const { test, expect } = require('./support/test');
const { setup } = require('./qa-domains-fixtures');
const { attachmentKey } = require('./fixtures');
const { readFileSync } = require('node:fs');
const path = require('node:path');

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
async function openExpense(page) {
  await setup(page);
  const rows = [
    { id: '9007199254741001', bookkeepingAmount: 12, transactionAmount: 12, expenseTypeId: '81', payTypeId: '82', expenseDate: '2026-09-02', expenseTime: '00:00:00', remark: '模拟午餐', transactionId: 'hidden-order', transactionStatus: '支付成功' },
    { id: '9007199254741002', bookkeepingAmount: 20, transactionAmount: 25, expenseTypeId: '81', payTypeId: '82', expenseDate: '2026-09-01', expenseTime: '12:30:00', expenseDesc: '模拟食堂(99999999999999999999)', counterparty: '模拟餐饮公司', deviceName: '模拟设备' },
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
  await expect(page.getByRole('region', { name: '编辑支出', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  const multi = page.getByRole('button', { name: '批量选择', exact: true });
  await expect(multi).toHaveText('多选');
  await multi.click();
  await expect(page.locator('.ledger-select')).toHaveCount(2);
  const select = page.getByRole('button', { name: '选择支出：模拟午餐，¥12.00', exact: true });
  await select.click();
  await expect(select).toHaveAttribute('aria-pressed', 'true');
  await expect(select).toHaveClass(/ledger-checked/);
  await expect(page.locator('.filter-footer .summary')).toHaveText('已选 1 笔 · 合计 ¥12.00');
  await expect(page.getByRole('button', { name: '删除选中 1 笔', exact: true })).toBeVisible();
  const cancel = page.getByRole('button', { name: '退出批量选择', exact: true });
  await expect(cancel).toHaveText('取消');
  await cancel.click();
  await expect(page.locator('.ledger-select')).toHaveCount(0);
  await expect(page.locator('.filter-footer .summary')).toHaveText('2 笔 · 合计 ¥32.00');
  await multi.click();
  await select.click();
  await page.getByRole('button', { name: '选择支出：模拟餐饮公司，¥20.00', exact: true }).click();
  await expect(page.locator('.filter-footer .summary')).toHaveText('已选 2 笔 · 合计 ¥32.00');
  await page.getByRole('button', { name: '删除选中 2 笔', exact: true }).click();
  await page.getByRole('button', { name: '确定', exact: true }).click();
  await expect(page.locator('.expense-day')).toHaveCount(0);
  await expect(multi).toHaveCount(0);
  expect(state.deleted).toEqual(['9007199254741001', '9007199254741002']);
});
test('左滑不误触编辑，删除失败可重试且使用字符串 ID', async ({ page }) => {
  const state = await openExpense(page);
  await swipe(page, 0, -100);
  await expect(page.locator('.ledger-delete')).toHaveCount(1);
  await expect(page.getByRole('region', { name: '编辑支出', exact: true })).toHaveCount(0);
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

test('支出按年度查询，全部年份跨页合并、失败重试后可从顶部切回单年', async ({ page, apiMock }) => {
  const ok = data => ({ json: { code: 0, message: null, data } });
  const requests = [];
  const currentYear = new Date().getFullYear();
  const rows = Array.from({ length: 50 }, (_, index) => ({
    id: String(index + 1), bookkeepingAmount: 0.1, expenseDate: '2026-11-28', expenseTime: '09:10:00',
    expenseTypeId: '81', payTypeId: '82', counterparty: '模拟早餐店', expenseDesc: '早餐套餐',
  }));
  const previous = { ...rows[0], id: '52', expenseDate: '2025-11-28', expenseTime: '18:00:00' };
  const records = [...rows, { ...rows[0], id: '51', bookkeepingAmount: -0.3 }, previous];
  const years = [];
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
    'GET /api/expense/statisticsByMonth': ok([2026, 2025].map(year => ({
      year, month: 11, detail: [{ typeId: '81', typeName: '餐饮', bookkeepingAmount: year === 2026 ? 4.7 : 0.1 }],
    }))),
    'GET /api/expense/query': req => {
      const params = new URL(req.url()).searchParams;
      const current = Number(params.get('page'));
      if (params.has('year')) {
        const year = params.get('year');
        years.push([year, current]);
        const items = records.filter(row => row.expenseDate.startsWith(year + '-'));
        return ok({ items: items.slice(0, 50), total: items.length, totalAmount: items.reduce((sum, row) => sum + row.bookkeepingAmount, 0).toFixed(2) });
      }
      requests.push(current);
      if (requests.length === 2) return { json: { code: 1, message: '模拟加载失败' } };
      const items = current === 1 ? rows : records.slice(49);
      return ok({ items, total: 52, totalAmount: '4.80' });
    },
  });
  await page.goto('/#/pages/finance/expense');
  const summary = page.locator('.filter-footer .summary');
  await expect(summary).toBeVisible();
  expect(years).toEqual([[String(currentYear), 1]]);
  const filters = page.getByRole('button', { name: '筛选支出', exact: true });
  const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
  await filters.click();
  await selectOption(page, sheet, '年份', '全部年份');
  await sheet.getByRole('button', { name: '确定', exact: true }).click();
  await expect(summary).toHaveText('全部年份 · 52 笔 · 合计 ¥4.80');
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
  await selectOption(page, page, '选择年份', '2025');
  await expect(summary).toHaveText('1 笔 · 合计 ¥0.10');
  await expect(page.locator('.expense-row')).toHaveCount(1);
  expect(years).toEqual([[String(currentYear), 1], ['2025', 1]]);
  await filters.click();
  await expect(sheet.locator('uni-picker[aria-label="年份"] .form-field-picker-value')).toContainText('2025');
});

const ok = data => ({ json: { code: 0, message: null, data } });
const fail = message => ({ json: { code: 1, message, data: null } });
const button = (scope, name) => scope.getByRole('button', { name, exact: true });

async function openExpenseEntry(page, apiMock, handlers, create = false, tags = []) {
  const row = { id: '701', expenseDate: '2026-12-01', expenseTime: '12:00:00', expenseTypeId: '81', payTypeId: '82', expenseDesc: '模拟采购', bookkeepingAmount: 700, tags };
  const dictionaries = {
    exp_type: [{ id: '81', dictLabel: '采购' }], pay_type: [{ id: '82', dictLabel: '银行卡' }],
    device_type: [
      { id: '91', dictLabel: '模拟电脑', icon: 'svg:device-laptop', color: '#236ddd' },
      { id: '9223372036854775807', dictLabel: '模拟电脑', icon: 'lucide:monitor', color: '#f47c28' },
      { id: '92', dictLabel: '平板', icon: 'svg:ipad', color: '#6366f1' },
      { id: '93', dictLabel: '耳机', icon: 'solar:headphones-round-sound-line-duotone', color: '#0d9488' },
      { id: '94', dictLabel: '相机', icon: 'solar:camera-line-duotone', color: '#db6b33' },
      { id: '95', dictLabel: '键盘', icon: 'solar:keyboard-line-duotone', color: '#9251d4' },
    ],
  };
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'expense-device-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/userDictType/getByDictType': request => ok({ dictDetailList: dictionaries[new URL(request.url()).searchParams.get('dictType')] }),
    'GET /api/expense/statisticsByMonth': ok([]),
    'GET /api/expense/query': ok({ items: [row], total: 1, totalAmount: '700.00' }),
    ...handlers,
  });
  await page.goto('/#/pages/finance/expense');
  if (create) await button(page, '新增').click();
  else await page.getByRole('button', { name: /^编辑支出：/ }).click();
  return page.getByRole('region', { name: create ? '新增支出' : '编辑支出', exact: true });
}

test('支出直接移除标签，取消保留原选择，保存可移除单个和最后一个标签', async ({ page, apiMock }, info) => {
  const tags = [
    { id: '9007199254741093', name: '出差', icon: 'lucide:tag', color: '#236ddd', isEnabled: 1 },
    { id: '9007199254741094', name: '模拟已停用的长名称采购报销标签', icon: null, color: null, isEnabled: 0 },
  ];
  const writes = [];
  const entry = await openExpenseEntry(page, apiMock, {
    'PUT /api/expense': request => {
      writes.push(request.postDataJSON());
      return ok(true);
    },
  }, false, tags);
  const edit = page.getByRole('button', { name: /^编辑支出：/ });
  const first = button(entry, '移除标签：' + tags[0].name);
  const second = button(entry, '移除标签：' + tags[1].name);
  await expect(second).toBeVisible();
  await waitForMotion(page);
  await page.screenshot({ path: info.outputPath('expense-tag-removal.png') });
  await second.tap();
  await expect(second).toHaveCount(0);
  await expect(first).toBeVisible();
  await button(entry, '取消').click();
  await expect(edit).toContainText(tags[1].name);
  expect(writes).toEqual([]);

  await edit.click();
  await second.tap();
  await button(entry, '保存').click();
  await expect(edit).toContainText(tags[0].name);
  await expect(edit).not.toContainText(tags[1].name);
  expect(writes).toEqual([{ id: '701', tagIds: [tags[0].id] }]);

  await edit.click();
  await first.tap();
  await expect(first).toHaveCount(0);
  await expect(button(entry, '选择标签')).toBeEnabled();
  await button(entry, '保存').click();
  await expect(edit).toBeVisible();
  await expect(edit).not.toContainText(tags[0].name);
  expect(writes).toEqual([{ id: '701', tagIds: [tags[0].id] }, { id: '701', tagIds: [] }]);
});

async function openDevice(page, apiMock, handlers, create = false) {
  const entry = await openExpenseEntry(page, apiMock, handlers, create);
  await button(entry, '关联设备').click();
  return { entry, device: page.getByRole('dialog', { name: '关联设备', exact: true }) };
}

const tabletPreview = {
  contentType: 'image/svg+xml',
  body: `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="120" viewBox="0 0 96 120">
    <defs><linearGradient id="screen" x2="1" y2="1"><stop stop-color="#212349"/><stop offset=".54" stop-color="#8264ed"/><stop offset="1" stop-color="#f3b3ca"/></linearGradient></defs>
    <rect x="4" width="88" height="120" rx="10" fill="#242634"/>
    <rect x="9" y="5" width="78" height="110" rx="6" fill="url(#screen)"/>
    <path d="M10 92Q53 110 87 32V65Q45 114 10 102" fill="#ffd1d0"/>
    <path d="M9 73Q35 89 87 21Q40 112 9 91" fill="#81cfff"/>
  </svg>`,
};

// 读取图片原始尺寸时直接定位 img，避免在 H5 主环境中对 uni-app 的自定义 input 做原生控件角色推断。
async function expectDevicePhoto(page, name, width, container = '.device-choice') {
  const image = page.locator(container + ' .device-photo[aria-label="' + name + '图片"] img');
  await expect(image).toHaveAttribute('src', /^blob:/);
  await expect(image).toHaveJSProperty('naturalWidth', width);
}

test('支出编辑和关联设备列表共享原图，缺图和加载失败才回退分类图标，换绑后更新', async ({ page, apiMock }, info) => {
  const tablet = { id: '9007199254740998', name: '随行平板 Mini', spec: '256 GB · 星光色', type: '92', fileId: attachmentKey(301), purchaseDate: '2026-11-19' };
  const laptop = { id: '902', name: '轻薄工作本 Pro', spec: '32 GB + 1 TB', type: '91', fileId: attachmentKey(302) };
  const items = [laptop, { id: '903', name: '模拟键盘', type: '95' },
    { id: '904', name: '模拟键盘二', type: '95', fileId: attachmentKey(303) },
    { id: '905', name: '模拟键盘三', type: '95', fileId: attachmentKey(304) }];
  const row = { id: '701', expenseDate: '2026-11-19', expenseTime: '14:43:00', expenseTypeId: '81', payTypeId: '82',
    transactionAmount: 700, bookkeepingAmount: 700, deviceId: tablet.id, deviceName: tablet.name, remark: '出差用平板' };
  let release, details = 0, downloads = 0;
  const gate = new Promise(resolve => { release = resolve; });
  try {
    const entry = await openExpenseEntry(page, apiMock, {
      'GET /api/expense/query': ok({ items: [row], total: 1, totalAmount: '700.00' }),
      'GET /api/expense/701/device': () => { details++; return ok({ device: tablet, defaults: {} }); },
      'GET /api/device/query': ok({ items, total: items.length }),
      ['GET /api/file/preview/' + tablet.fileId]: async request => {
        downloads++;
        expect(request.headers().authorization).toBe('Bearer expense-device-fixture');
        await gate;
        return tabletPreview;
      },
      ['GET /api/file/preview/' + laptop.fileId]: { contentType: 'image/avif', body: readFileSync(path.join(__dirname, '../fixtures/device-preview.avif')) },
      ['GET /api/file/preview/' + items[2].fileId]: { status: 404 },
      ['GET /api/file/preview/' + items[3].fileId]: { contentType: 'image/png', body: '模拟图片解码失败' },
      'PUT /api/expense/701/device': request => {
        expect(request.postDataJSON()).toEqual({ deviceId: laptop.id });
        return ok(laptop);
      },
    });
    const field = button(entry, '关联设备');
    await expect(field).toContainText(tablet.spec);
    await expect(field.locator('.device-badge')).toHaveAttribute('aria-busy', 'true');
    const before = await stableBox(field);
    release();
    await expectDevicePhoto(page, tablet.name, 96, '.entry-device');
    await expect(field.locator('.device-badge')).toHaveAttribute('aria-busy', 'false');
    expect((await stableBox(field)).height).toBe(before.height);
    await button(entry, '更多').click();
    await expect(entry.getByRole('spinbutton', { name: '退款金额' })).toBeVisible();
    await waitForMotion(page);
    await page.screenshot({ path: info.outputPath('expense-device-entry.png') });
    await field.getByText(tablet.name).click();
    const device = page.getByRole('dialog', { name: '关联设备', exact: true });
    const choice = item => button(device, '选择设备：' + item.name);
    await expectDevicePhoto(page, tablet.name, 96);
    await expect(choice(tablet)).toHaveAttribute('aria-pressed', 'true');
    await expectDevicePhoto(page, laptop.name, 8);
    const fallback = item => choice(item).locator('.device-cover .category-icon-image img');
    await expect(fallback(items[1])).toBeVisible();
    const icon = await fallback(items[1]).getAttribute('src');
    expect(Buffer.from(icon.split(',')[1], 'base64').toString('utf8')).toContain('#9251d4');
    for (const item of items.slice(2)) await expect(fallback(item)).toHaveAttribute('src', icon);
    expect([details, downloads]).toEqual([1, 1]);
    await waitForMotion(page);
    await page.screenshot({ path: info.outputPath('expense-device-photos.png') });
    await choice(laptop).click();
    await button(device, '保存').click();
    await expect(device).toHaveCount(0);
    await expect(field).toContainText(laptop.name);
    await expectDevicePhoto(page, laptop.name, 8, '.entry-device');
    await expect(entry.getByRole('spinbutton', { name: '退款金额' })).toBeVisible();
  } finally { release(); }
});

test('支出关联新设备按 ID 选择同名类型，关闭类型选择不改变设备草稿', async ({ page, apiMock }) => {
  const writes = [];
  const { device, entry } = await openDevice(page, apiMock, {
    'GET /api/expense/701/device': ok({ device: null, defaults: { name: '模拟采购', purchasePrice: 700, purchaseDate: '2026-12-01', status: '1' } }),
    'GET /api/device/query': ok({ items: [], total: 0 }),
    'POST /api/expense/701/device': request => {
      writes.push(request.postDataJSON());
      return ok({ id: '777', name: '模拟工作站' });
    },
  });
  await expect(button(device, '已有设备')).toHaveAttribute('aria-pressed', 'true');
  await button(device, '新建设备').click();
  await expect(button(device, '新建设备')).toHaveAttribute('aria-pressed', 'true');
  await expect(device.getByRole('textbox', { name: '设备名称', exact: true })).toBeInViewport({ ratio: 1 });
  await expect(device.getByRole('textbox', { name: '备注', exact: true })).toBeInViewport({ ratio: 1 });
  await expect(button(device, '保存')).toBeInViewport({ ratio: 1 });
  await device.getByRole('textbox', { name: '设备名称', exact: true }).fill('模拟工作站');
  await button(device, '设备类型').click();
  const picker = page.getByRole('dialog', { name: '选择设备类型', exact: true });
  await expect(button(picker, '未分类')).toHaveAttribute('aria-pressed', 'true');
  const choices = button(picker, '模拟电脑');
  await expect(choices).toHaveCount(2);
  await choices.nth(1).click();
  await expect(picker).toHaveCount(0);
  await button(device, '设备类型').click();
  await expect(choices.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await button(picker, '关闭').click();
  await expect(picker).toHaveCount(0);
  await expect(device.getByRole('textbox', { name: '设备名称' })).toHaveValue('模拟工作站');
  await button(device, '保存').click();
  await expect(device).toHaveCount(0);
  await expect(entry).toContainText('模拟工作站');
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ type: '9223372036854775807', name: '模拟工作站', purchasePrice: 700 });
});

test('关联设备初载失败仅重试详情，候选短页可见且仅重试失败页', async ({ page, apiMock }) => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const pages = [], writes = [];
  let details = 0;
  const first = { id: '800', name: '模拟耳机' };
  const other = { id: '9007199254740999', name: '模拟旅行相机' };
  try {
    const { device, entry } = await openDevice(page, apiMock, {
      'GET /api/expense/701/device': async () => {
        if (++details === 1) { await gate; return fail('暂时不能读取关联'); }
        return ok({ device: null, defaults: { name: '模拟采购', status: '1' } });
      },
      'GET /api/device/query': request => {
        const query = new URL(request.url()).searchParams;
        expect(query.get('pageSize')).toBe('30');
        const number = Number(query.get('page'));
        pages.push(number);
        if (number === 2 && pages.length === 2) return fail('后续设备读取失败');
        return ok({ items: number === 1 ? [first] : number === 2 ? [first, other] : [], total: null });
      },
      'PUT /api/expense/701/device': request => {
        writes.push(request.postDataJSON());
        return ok(other);
      },
    });
    await expect(device.getByRole('status', { name: '正在加载设备关联' })).toBeVisible();
    await expect(button(device, '保存')).toHaveCount(0);
    release();
    await expect(device.getByRole('alert')).toContainText('暂时不能读取关联');
    await expect(button(device, '保存')).toHaveCount(0);
    expect(pages).toEqual([]);
    await button(device, '重试').click();
    await expect(device.getByRole('alert')).toContainText('后续设备读取失败');
    await expect(button(device, '选择设备：模拟耳机')).toBeVisible();
    expect(pages).toEqual([1, 2]);
    await button(device, '重试加载').click();
    await expect.poll(() => pages).toEqual([1, 2, 2, 3]);
    await expect(button(device, '选择设备：模拟耳机')).toHaveCount(1);
    await button(device, '选择设备：模拟旅行相机').click();
    await button(device, '保存').click();
    await expect(device).toHaveCount(0);
    await expect(entry).toContainText(other.name);
    expect(writes).toEqual([{ deviceId: other.id }]);
    expect(details).toBe(2);
  } finally {
    release();
  }
});

test('新增支出先暂存新设备，小屏编辑时固定保存操作，取消后保留原草稿', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 360, height: 640 });
  let searches = 0;
  const { entry, device } = await openDevice(page, apiMock, {
    'GET /api/device/query': () => { searches++; return ok({ items: [], total: 0 }); },
  }, true);
  await expect(device.getByText('暂无设备')).toBeVisible();
  await button(device, '新建设备').click();
  const name = device.getByRole('textbox', { name: '设备名称', exact: true });
  await name.fill('模拟旅行平板');
  const save = button(device, '保存');
  await waitForMotion(page);
  const y = (await stableBox(save)).y;
  await device.getByRole('textbox', { name: '备注', exact: true }).fill('仅暂存');
  await expect(save).toBeInViewport({ ratio: 1 });
  expect((await stableBox(save)).y).toBeCloseTo(y, 0);
  await page.screenshot({ path: info.outputPath('expense-device-create.png') });
  await save.click();
  await expect(device).toHaveCount(0);
  await expect(entry).toContainText('模拟旅行平板');
  await button(entry, '关联设备').click();
  await expect(name).toHaveValue('模拟旅行平板');
  expect(searches).toBe(1);
  await button(device, '已有设备').click();
  await expect(device.getByText('暂无设备')).toBeVisible();
  expect(searches).toBe(2);
  await button(device, '新建设备').click();
  await expect(name).toHaveValue('模拟旅行平板');
  await name.fill('模拟取消修改');
  await button(device, '取消').click();
  await expect(device).toHaveCount(0);
  await expect(entry).toContainText('模拟旅行平板');
  await button(entry, '取消设备关联').click();
  await expect(entry).not.toContainText('模拟旅行平板');
});

test('支出关联设备整行单选，翻页时固定搜索和操作，切换方式保留选择', async ({ page, apiMock }, info) => {
  const items = [
    ['随行平板 Mini', '92', '256 GB · 星光色'],
    ['无线降噪耳机', '93', '深空灰'],
    ['轻薄工作本 Pro', '91', '32 GB + 1 TB'],
    ['旅行相机 X2', '94', '银色 · 变焦套装'],
    ['机械键盘 K75', '95', '琥珀系列 · 白色 · 静音轴'],
    ['书房显示器', '9223372036854775807', '27 英寸 4K'],
    ['智能恒温壶'],
  ].map(([name, type, spec], i) => ({ id: String(700 + i), name, type, spec, purchaseDate: '2026-11-' + (29 - i) }));
  const more = Array.from({ length: 24 }, (_, i) => ({ id: String(800 + i), name: '模拟备用设备 ' + (i + 1) }));
  items[0].fileId = attachmentKey(305);
  const rows = [...items, ...more];
  const pages = [];
  const { entry, device } = await openDevice(page, apiMock, {
    ['GET /api/file/preview/' + items[0].fileId]: tabletPreview,
    'GET /api/device/query': request => {
      const query = new URL(request.url()).searchParams;
      const page = Number(query.get('page'));
      pages.push(page);
      return ok({ items: rows.slice((page - 1) * 30, page * 30), total: rows.length });
    },
  }, true);
  const save = button(device, '保存');
  const search = device.getByRole('textbox', { name: '搜索设备' });
  const first = button(device, '选择设备：随行平板 Mini');
  const laptop = button(device, '选择设备：轻薄工作本 Pro');
  await expect(first).toBeInViewport({ ratio: 1 });
  await expectDevicePhoto(page, items[0].name, 96);
  await expect(save).toBeDisabled();
  await first.getByText('随行平板 Mini').click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await laptop.getByText('32 GB + 1 TB').click();
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  await expect(laptop).toHaveAttribute('aria-pressed', 'true');
  await expect(laptop).toContainText(items[2].purchaseDate);
  await waitForMotion(page);
  const searchY = (await stableBox(search)).y;
  const saveY = (await stableBox(save)).y;
  await page.screenshot({ path: info.outputPath('expense-device-selection.png') });
  await laptop.hover();
  await page.mouse.wheel(0, 10000);
  const last = button(device, '选择设备：模拟备用设备 24');
  await expect(last).toBeAttached();
  await page.mouse.wheel(0, 10000);
  await expect(last).toBeInViewport({ ratio: 1 });
  expect(pages).toEqual([1, 2]);
  expect((await stableBox(search)).y).toBeCloseTo(searchY, 0);
  expect((await stableBox(save)).y).toBeCloseTo(saveY, 0);
  await button(device, '新建设备').click();
  await device.getByRole('textbox', { name: '设备名称' }).fill('模拟草稿');
  await button(device, '已有设备').click();
  await expect(laptop).toHaveAttribute('aria-pressed', 'true');
  await button(device, '新建设备').click();
  await expect(device.getByRole('textbox', { name: '设备名称' })).toHaveValue('模拟草稿');
  await button(device, '已有设备').click();
  await save.click();
  await expect(device).toHaveCount(0);
  await expect(entry).toContainText('轻薄工作本 Pro');
  await expect(button(entry, '关联设备')).toContainText('32 GB + 1 TB');
});

test('支出关联设备按名称即时搜索，忽略迟到结果，清空后保留所选设备', async ({ page, apiMock }) => {
  await page.clock.install();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const items = [{ id: '901', name: '模拟耳机' }, { id: '902', name: '模拟平板' }];
  const isHeadphones = url => new URL(url).searchParams.get('name') === '耳机';
  try {
    const { device } = await openDevice(page, apiMock, {
      'GET /api/device/query': async request => {
        const query = new URL(request.url()).searchParams;
        expect(query.get('page')).toBe('1');
        if (isHeadphones(request.url())) await gate;
        const matches = items.filter(item => item.name.includes(query.get('name') || ''));
        return ok({ items: matches, total: matches.length });
      },
    }, true);
    const headphones = button(device, '选择设备：模拟耳机');
    const tablet = button(device, '选择设备：模拟平板');
    await expect(headphones).toBeVisible();
    await tablet.click();
    const search = device.getByRole('textbox', { name: '搜索设备' });
    const sent = page.waitForRequest(request => isHeadphones(request.url()));
    await search.fill('耳机');
    await page.clock.fastForward(250);
    await sent;
    await expect(tablet).toHaveCount(0);
    await search.fill(' 平板 ');
    await page.clock.fastForward(250);
    await expect(tablet).toHaveAttribute('aria-pressed', 'true');
    const oldResponse = page.waitForResponse(response => isHeadphones(response.url()));
    release();
    await (await oldResponse).finished();
    await expect(tablet).toHaveAttribute('aria-pressed', 'true');
    await expect(headphones).toHaveCount(0);
    await search.fill('不存在的设备');
    await page.clock.fastForward(250);
    await expect(device.getByText('未找到匹配的设备')).toBeVisible();
    await expect(device.getByText('模拟平板', { exact: true })).toBeVisible();
    await button(device, '清空搜索').click();
    await expect(search).toHaveValue('');
    await expect(headphones).toBeVisible();
    await expect(tablet).toHaveAttribute('aria-pressed', 'true');
  } finally {
    release();
  }
});

test('支出已关联设备置顶，隐藏单选项，解除前显示原设备', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.emulateMedia({ colorScheme: 'dark' });
  const current = { id: '9007199254740998', name: '模拟随行平板', type: '92', spec: '128 GB', purchaseDate: '2026-10-20', fileId: attachmentKey(306) };
  const other = { id: '910', name: '模拟无线降噪耳机', type: '93', purchaseDate: '2026-12-01' };
  let removed = 0;
  const { device, entry } = await openDevice(page, apiMock, {
    'GET /api/expense/701/device': ok({ device: current, defaults: {} }),
    ['GET /api/file/preview/' + current.fileId]: tabletPreview,
    'GET /api/device/query': ok({ items: [other, current], total: 2 }),
    'DELETE /api/expense/701/device': () => { removed++; return ok(true); },
  });
  const row = button(device, '选择设备：' + current.name);
  const candidate = button(device, '选择设备：' + other.name);
  await expect(candidate).toBeInViewport({ ratio: 1 });
  await expectDevicePhoto(page, current.name, 96);
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await expect(row).toContainText('已关联');
  await expect(button(device, '新建设备')).toHaveCount(0);
  await expect(device.getByRole('group', { name: '关联方式' })).toHaveCount(0);
  expect((await stableBox(row)).y).toBeLessThan((await stableBox(candidate)).y);
  await candidate.click();
  await expect(row).toHaveAttribute('aria-pressed', 'false');
  await expect(candidate).toHaveAttribute('aria-pressed', 'true');
  await expect(device.getByText('已选 ' + other.name, { exact: true })).toBeVisible();
  await waitForMotion(page);
  await page.screenshot({ path: info.outputPath('expense-device-linked-dark.png') });
  await button(device, '解除设备关联').click();
  const confirm = page.getByRole('dialog', { name: '解除设备关联', exact: true });
  await expect(confirm).toContainText(current.name);
  expect(removed).toBe(0);
  await button(confirm, '确定').click();
  await expect(device).toHaveCount(0);
  await expect(button(entry, '关联设备')).toContainText('选择或新建');
  await expect(entry.locator('.device-photo')).toHaveCount(0);
  expect(removed).toBe(1);
});

const { test, expect } = require('./support/test');
const { openAppearance, swipeCategory } = require('./support/category-field');
const { waitForMotion } = require('./support/motion');
const { stableBox } = require('./support/geometry');
const { expectPhoneConfirmation } = require('./support/confirmation');
const spacing = require('../../src/styles/spacing.json');

const ok = data => ({ json: { code: 0, message: null, data } });
const exercise = [
  { id: '9223372036854775701', dictLabel: '散步', dictType: 'exercise_type', icon: 'mdi:walk', color: '#95c918', isEnabled: 1, sortOrder: 0, preset: true },
  { id: '9223372036854775702', dictLabel: '跑步', dictType: 'exercise_type', icon: 'mdi:run', color: '#22ab53', isEnabled: 1, sortOrder: 10, preset: false },
  { id: '9223372036854775703', dictLabel: '平板支撑', dictType: 'exercise_type', icon: 'mdi:weight-lifter', color: '#187cdb', isEnabled: 1, sortOrder: 20, preset: false },
];
const device = { id: '9223372036854775704', dictLabel: '模拟设备', dictType: 'device_type', isEnabled: 1, sortOrder: 0 };
function gate() {
  let release;
  const promise = new Promise(resolve => { release = resolve; });
  return { promise, release };
}
async function open(page, apiMock, handlers, group = null) {
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'category-status-fixture'));
  apiMock({
    'GET /api/menu/all': ok([{ id: '2201', path: '/profile/category-management', meta: { menuId: '2201', title: '分类管理', hideInMenu: true } }]),
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: ['user'] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/userDictType/getByDictType': ok({ dictDetailList: [] }),
    'GET /api/userDictType/dictTypeEnum': ok([{ value: 'exercise_type', label: '运动类型' }, { value: 'device_type', label: '设备类型' }]),
    'GET /api/userDictData/query': request => {
      const items = new URL(request.url()).searchParams.get('dictType') === device.dictType ? [device] : exercise;
      return ok({ items, total: items.length });
    },
    ...handlers,
  });
  await page.goto('/#/pages/records/categories?dictType=exercise_type');
  if (group) {
    await expect(page.getByRole('button', { name: '查看分类' + group, exact: true })).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('button', { name: '查看分类散步', exact: true })).toBeInViewport({ ratio: 1 });
  } else {
    await expect(toggle(page, '散步')).toBeChecked();
    await expect(toggle(page, '散步')).toBeInViewport({ ratio: 1 });
  }
  await expect(page.locator('html')).not.toHaveClass(/aio-page-motion/);
}
const toggle = (page, name) => page.getByRole('switch', { name: '启用分类：' + name, exact: true });
const row = (page, name) => page.locator('.category-row').filter({ has: toggle(page, name) });

test('通用分类按字典推荐常用图标，搜索支持中文名称和完整编号', async ({ page, apiMock }, info) => {
  const cases = [
    ['exercise_type', '运动类型', 'mdi:run', '跑步'],
    ['device_type', '设备类型', 'svg:device-smartphone', '手机'],
    ['exp_type', '支出类型', 'mdi:food', '餐饮'],
    ['income_type', '收入类型', 'mdi:briefcase', '工资'],
    ['pay_type', '支付类型', 'mdi:cash', '现金'],
    ['household_type', '生活用品类型', 'mdi:tag', '标签'],
  ];
  await open(page, apiMock, {
    'GET /api/userDictType/dictTypeEnum': ok(cases.map(([value, label]) => ({ value, label, maxLevel: value === 'household_type' ? 2 : 1 }))),
    'GET /api/userDictData/query': request => {
      const dictType = new URL(request.url()).searchParams.get('dictType');
      const items = dictType === 'exercise_type' ? exercise : [{ ...device, dictType, dictLabel: dictType }];
      return ok({ items, total: items.length });
    },
  });
  for (const [type, , icon, label] of cases) {
    if (type !== 'exercise_type') {
      await page.getByRole('button', { name: '返回', exact: true }).click();
      const titles = { device_type: '设备分类', exp_type: '支出分类', income_type: '收入分类', pay_type: '支付方式', household_type: '生活用品分类' };
      await page.getByRole('button', { name: titles[type], exact: true }).click();
      await expect(toggle(page, type)).toBeChecked();
    }
    await page.getByRole('button', { name: '新增分类', exact: true }).click();
    const editor = page.getByRole('dialog', { name: '新增分类', exact: true });
    const field = editor.getByRole('button', { name: '图标和颜色', exact: true });
    await expect(field).toBeVisible();
    await expect(editor.getByText(/^(新增|编辑|运动分类|设备分类|支出分类|收入分类|支付方式|生活用品分类)$/)).toHaveCount(0);
    await expect(editor.getByRole('switch', { name: '启用分类', exact: true })).toBeChecked();
    await expect(editor.getByRole('textbox')).toHaveCount(1);
    const dialog = await openAppearance(page, editor);
    const buttons = dialog.getByRole('button', { name: /^选择图标 / });
    await expect(buttons.first()).toHaveAccessibleName('选择图标 ' + icon);
    const firstColor = dialog.getByRole('button', { name: /^选择颜色 / }).first();
    await expect(firstColor).toHaveAccessibleName('选择颜色 ' + (type === 'device_type' ? '#000000' : '#4ecdc4'));
    await expect(firstColor).toHaveAttribute('aria-pressed', 'true');
    await expect(dialog.getByRole('button', { name: '选择颜色 #000000', exact: true })).toHaveCount(1);
    await waitForMotion(page);
    await page.screenshot({ path: info.outputPath(type + '.png') });
    const search = dialog.getByRole('textbox', { name: '搜索图标', exact: true });
    await search.fill(label);
    const choice = dialog.getByRole('button', { name: '选择图标 ' + icon, exact: true });
    await choice.click();
    await expect(choice).toHaveAttribute('aria-pressed', 'true');
    await search.fill('  SVG:AB-WHEEL ');
    await expect(buttons).toHaveCount(1);
    await expect(buttons.first()).toHaveAccessibleName('选择图标 svg:ab-wheel');
    await dialog.getByRole('button', { name: '取消', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(field).toContainText('无图标');
    await editor.getByRole('button', { name: '取消', exact: true }).click();
    await expect(editor).toHaveCount(0);
  }
});

// Chrome 的 GPU 局部重绘会让半透明圆角的抗锯齿像素在两帧间发生变化。
// 仅逐像素比对用例固定软件渲染，保留四个区域的完整 PNG 和零容差断言。
const pixelTest = test.extend({
  launchOptions: [async ({ launchOptions }, use) => {
    await use({ ...launchOptions, args: [...(launchOptions.args || []), '--disable-gpu'] });
  }, { scope: 'worker' }],
});

// 比较开关之外实际绘制的像素，包括图标底色、分类名、编辑提示和整个点击区。
async function rowAppearance(category) {
  // H5 图标由本地 SVG 生成，列表可点击时图片可能仍在解码。只比较图标和行布局均已稳定的帧。
  await category.locator('.category-icon-image img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
  await waitForMotion(category.page());
  await stableBox(category);
  return Promise.all([
    category.locator('.category-art'),
    category.locator('.category-name'),
    category.getByRole('button', { name: '编辑分类' }),
    category.locator('.category-chevron'),
  ].map(part => part.screenshot()));
}
async function expectRowAppearance(category, before) {
  const after = await rowAppearance(category);
  for (const [index, name] of ['分类图标', '分类名称', '编辑区域', '编辑提示'].entries()) {
    if (!after[index].equals(before[index])) {
      await test.info().attach(name + '切换前', { body: before[index], contentType: 'image/png' });
      await test.info().attach(name + '切换后', { body: after[index], contentType: 'image/png' });
    }
    expect(after[index].equals(before[index]), name + '的外观应保持一致').toBe(true);
  }
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  pixelTest(`通用分类并发切换，失败只恢复该行 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const first = gate(), second = gate(), writes = [];
    await open(page, apiMock, {
      'PUT /api/userDictData': async request => {
        const { id, isEnabled } = request.postDataJSON();
        expect(request.postDataJSON()).toEqual({ id, isEnabled });
        writes.push({ id, isEnabled });
        if (id === exercise[0].id && writes.filter(write => write.id === id).length === 1) {
          await first.promise;
          return { json: { code: 1, message: '模拟保存失败', data: null } };
        }
        if (id === exercise[1].id) await second.promise;
        return ok(true);
      },
    });
    try {
      const walk = toggle(page, '散步'), run = toggle(page, '跑步');
      const walkRow = row(page, '散步');
      const before = await rowAppearance(walkRow);
      await walk.click();
      await expect(walk).not.toBeChecked();
      await expect(walk).toHaveAttribute('aria-readonly', 'true');
      await expect(walkRow.getByRole('button', { name: '编辑分类' })).toBeDisabled();
      await swipeCategory(page, '散步');
      await expect(walkRow.getByRole('button', { name: '停用分类：散步' })).toHaveCount(0);
      await expectRowAppearance(walkRow, before);
      await swipeCategory(page, '跑步');
      await expect(row(page, '跑步').getByRole('button', { name: '删除分类' })).toBeEnabled();
      await swipeCategory(page, '跑步', 84);
      await expect(row(page, '跑步').getByRole('button', { name: '删除分类' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: '新增分类' })).toBeEnabled();
      await run.click();
      await expect(run).not.toBeChecked();
      await expect.poll(() => writes).toEqual(exercise.slice(0, 2).map(item => ({ id: item.id, isEnabled: 0 })));
      await expect(page.locator('.mobile-switch-spinner')).toHaveCount(0);
      const active = page.locator('.categories-page');
      await expect(active).toBeInViewport();
      await active.evaluate(pane => Promise.all(pane.getAnimations({ subtree: true })
        .filter(animation => animation.effect?.getTiming().iterations !== Infinity)
        .map(animation => animation.finished.catch(() => {}))));
      await page.screenshot({ path: info.outputPath('pending.png') });
      await walk.press('Space');
      await row(page, '平板支撑').getByRole('button', { name: '编辑分类' }).click();
      const editor = page.getByRole('dialog', { name: '编辑分类' });
      await expect(editor).toBeVisible();
      await editor.getByRole('button', { name: '取消' }).click();
      await expect(editor).toHaveCount(0);
      await expect(walk).toHaveAttribute('aria-readonly', 'true');
      const saved = page.waitForResponse(res => res.request().method() === 'PUT' && res.request().postDataJSON().id === exercise[1].id);
      second.release();
      await saved;
      await expect(run).toHaveAttribute('aria-readonly', 'false');
      await expect(run).not.toBeChecked();
      first.release();
      await expect(page.getByText('散步：模拟保存失败', { exact: true })).toBeVisible();
      await expect(walk).toBeChecked();
      await expect(run).not.toBeChecked();
      await expectRowAppearance(walkRow, before);
      await walk.click();
      await expect(walk).toHaveAttribute('aria-readonly', 'false');
      await expect(walk).not.toBeChecked();
      await expect(walkRow.getByRole('button', { name: '编辑分类' })).toBeEnabled();
      await expectRowAppearance(walkRow, before);
      expect(writes).toHaveLength(3);
    } finally { first.release(); second.release(); }
  });
}

test('返回目录切换分类时，上一类延迟写入不覆盖新列表', async ({ page, apiMock }) => {
  const pending = gate();
  await open(page, apiMock, {
    'PUT /api/userDictData': async () => { await pending.promise; return ok(true); },
  });
  try {
    const started = page.waitForRequest(req => req.method() === 'PUT' && req.url().endsWith('/userDictData'));
    await toggle(page, '散步').click();
    await started;
    await page.getByRole('button', { name: '返回', exact: true }).click();
    await page.getByRole('button', { name: '设备分类', exact: true }).click();
    await expect(toggle(page, '模拟设备')).toBeChecked();
    const saved = page.waitForResponse(res => res.request().method() === 'PUT');
    pending.release();
    await saved;
    await expect(page.locator('.categories-page .category-name')).toHaveText(['模拟设备']);
    await expect(toggle(page, '模拟设备')).toBeChecked();
  } finally { pending.release(); }
});

test('状态筛选立即生效，失败回到原位，旧刷新保留已确认的状态', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const failed = gate(), saved = gate(), refreshed = gate();
  const reads = [];
  let writes = 0, serverRows = exercise;
  await open(page, apiMock, {
    'PUT /api/userDictData': async request => {
      if (++writes === 1) {
        await failed.promise;
        return { json: { code: 1, message: '模拟筛选回退', data: null } };
      }
      await saved.promise;
      const { id, isEnabled } = request.postDataJSON();
      serverRows = serverRows.map(item => item.id === id ? { ...item, isEnabled } : item);
      return ok(true);
    },
    'GET /api/userDictData/query': async request => {
      const status = new URL(request.url()).searchParams.get('isEnabled');
      reads.push(status);
      const items = serverRows.filter(row => status == null || String(row.isEnabled) === status);
      if (reads.length === 3) await refreshed.promise;
      return ok({ items, total: items.length });
    },
  });
  try {
    const trigger = page.locator('.page-navigation').getByRole('button', { name: '筛选运动分类', exact: true });
    const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
    await trigger.click();
    const enabled = sheet.getByRole('button', { name: '已启用', exact: true });
    await enabled.click();
    await expect(enabled).toHaveAttribute('aria-pressed', 'true');
    expect(reads).toEqual([null]);
    await sheet.getByRole('button', { name: '确定', exact: true }).click();
    await expect(sheet).toBeHidden();
    await expect(trigger).toHaveAccessibleDescription('状态：已启用');
    await expect(page.locator('.categories-page .page-state')).toHaveAttribute('aria-busy', 'false');
    const names = page.locator('.categories-page .category-name');
    await toggle(page, '散步').click();
    await expect(names).toHaveText(['跑步', '平板支撑']);
    failed.release();
    await expect(names).toHaveText(['散步', '跑步', '平板支撑']);
    await toggle(page, '散步').click();
    await expect(names).toHaveText(['跑步', '平板支撑']);
    const list = page.locator('.mobile-page-scroll').filter({ has: page.locator('.categories-page') });
    const bounds = await list.boundingBox();
    const x = bounds.x + bounds.width / 2, y = bounds.y + 40;
    const touch = await page.context().newCDPSession(page);
    try {
      await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let step = 1; step <= 8; step++) {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + step * 18 }] });
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally { await touch.detach(); }
    await expect.poll(() => reads).toEqual([null, '1', '1']);
    const confirmed = page.waitForResponse(res => res.request().method() === 'PUT');
    saved.release();
    await confirmed;
    refreshed.release();
    await expect(page.locator('.categories-page .page-state')).toHaveAttribute('aria-busy', 'false');
    await expect(names).toHaveText(['跑步', '平板支撑']);
    await trigger.click();
    await sheet.getByRole('button', { name: '重置', exact: true }).click();
    await sheet.getByRole('button', { name: '关闭筛选', exact: true }).click();
    await expect(sheet).toBeHidden();
    await expect(names).toHaveText(['跑步', '平板支撑']);
    await trigger.click();
    await expect(enabled).toHaveAttribute('aria-pressed', 'true');
    await sheet.getByRole('button', { name: '重置', exact: true }).click();
    await sheet.getByRole('button', { name: '确定', exact: true }).click();
    await expect(names).toHaveText(['散步', '跑步', '平板支撑']);
    expect(reads).toEqual([null, '1', '1', null]);
  } finally { failed.release(); saved.release(); refreshed.release(); }
});

test('通用分类触底分页，失败只重试该页，删除后保留已加载行和后续记录', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.clock.install();
  const pending = gate();
  const calls = [];
  let items = [...exercise, ...Array.from({ length: 58 }, (_, index) => ({
    ...exercise[1], id: String(100 + index), dictLabel: '模拟分类' + index, sortOrder: (index + 3) * 10,
  }))];
  let attempts = 0;
  try {
    await open(page, apiMock, {
      'GET /api/userDictData/query': async request => {
        const query = new URL(request.url()).searchParams;
        const number = Number(query.get('page')), size = Number(query.get('pageSize'));
        calls.push(number);
        expect(size).toBe(30);
        if (number === 2 && ++attempts === 1) return { json: { code: 1, message: '模拟次页失败', data: null } };
        if (number === 2 && attempts === 2) await pending.promise;
        const batch = items.slice((number - 1) * size, number * size);
        return ok({ items: batch, total: null });
      },
      ['DELETE /api/userDictData/' + exercise[1].id]: () => {
        items = items.filter(item => item.id !== exercise[1].id);
        return ok(true);
      },
    });
    const list = page.locator('.categories-page .category-row');
    const scroller = page.locator('.mobile-page-scroll').filter({ has: page.locator('.categories-page') })
      .locator('.uni-scroll-view[style]').first();
    const scroll = async (distance) => {
      // H5 scrolltolower 对同一滚动容器有 200ms 节流，推进浏览器时间后再发出真实滚轮动作。
      await page.clock.runFor(220);
      const expected = await scroller.evaluate((el, down) => down ? el.scrollHeight - el.clientHeight : 0, distance > 0);
      await scroller.hover();
      await page.mouse.wheel(0, distance);
      const position = expect.poll(() => scroller.evaluate(el => Math.round(el.scrollTop)));
      if (distance > 0) await position.toBeGreaterThanOrEqual(expected - 1);
      else await position.toBe(0);
    };
    await expect(list).toHaveCount(30);
    expect(calls).toEqual([1]);
    await scroll(10000);
    await expect(page.getByRole('alert')).toContainText('模拟次页失败');
    await expect(list).toHaveCount(30);
    await scroll(-10000); await scroll(10000);
    expect(calls).toEqual([1, 2]);

    await page.getByRole('button', { name: '重试加载', exact: true }).click();
    await expect(page.getByRole('status', { name: '正在加载更多', exact: true })).toBeVisible();
    await scroll(-10000); await scroll(10000);
    expect(calls).toEqual([1, 2, 2]);
    pending.release();
    await expect(list).toHaveCount(60);
    await expect(toggle(page, '散步')).toHaveCount(1);
    await expect(toggle(page, '模拟分类57')).toHaveCount(0);
    await scroll(-10000);
    await swipeCategory(page, '跑步');
    await row(page, '跑步').getByRole('button', { name: '删除分类：跑步', exact: true }).click();
    await page.getByRole('dialog', { name: '删除跑步', exact: true }).getByRole('button', { name: '确定', exact: true }).click();
    await expect(list).toHaveCount(59);
    expect(calls).toEqual([1, 2, 2]);

    await scroll(-10000); await scroll(10000);
    await expect.poll(() => calls).toEqual([1, 2, 2, 2, 3]);
    await expect(toggle(page, '模拟分类57')).toHaveCount(1);
    await expect(list).toHaveCount(60);
    await expect(page.getByRole('status', { name: '正在加载更多', exact: true })).toHaveCount(0);
    await scroll(-10000); await scroll(10000);
    expect(calls).toEqual([1, 2, 2, 2, 3]);
  } finally {
    pending.release();
  }
});

test('预设不提供删除，私有分类并发删除和失败重试只影响当前行', async ({ page, apiMock }) => {
  const wait = gate();
  let reads = 0, attempts = 0;
  await open(page, apiMock, {
    'GET /api/userDictData/query': () => { reads++; return ok({ items: exercise, total: exercise.length }); },
    ['DELETE /api/userDictData/' + exercise[2].id]: async () => { await wait.promise; return ok(true); },
    ['DELETE /api/userDictData/' + exercise[1].id]: () => ++attempts === 1
      ? { json: { code: 1, message: '模拟删除失败', data: null } } : ok(true),
  });
  try {
    await swipeCategory(page, '散步');
    await expect(row(page, '散步').getByRole('button', { name: /^(停用|删除)分类/ })).toHaveCount(0);
    await swipeCategory(page, '平板支撑');
    await row(page, '平板支撑').getByRole('button', { name: '删除分类：平板支撑' }).click();
    const confirm = page.getByRole('dialog', { name: '删除平板支撑', exact: true });
    await expect(confirm).toContainText('删除「平板支撑」？无法撤销。');
    // 底色上方的透明区域也应能提交。
    await confirm.getByRole('button', { name: '确定', exact: true }).click({ position: { x: 12, y: 2 } });
    await expect(toggle(page, '平板支撑')).toBeDisabled();
    await expect(toggle(page, '跑步')).toBeEnabled();
    await swipeCategory(page, '跑步');
    await row(page, '跑步').getByRole('button', { name: '删除分类：跑步', exact: true }).click();
    const next = page.getByRole('dialog', { name: '删除跑步', exact: true });
    await expect(next).toBeVisible();
    wait.release();
    await expect(confirm).toHaveCount(0);
    await expect(toggle(page, '平板支撑')).toHaveCount(0);
    await next.getByRole('button', { name: '确定', exact: true }).click();
    await expect(next.getByRole('alert')).toHaveText('模拟删除失败');
    await expect(toggle(page, '跑步')).toBeChecked();
    await next.getByRole('button', { name: '确定', exact: true }).click();
    await expect(toggle(page, '跑步')).toHaveCount(0);
    await expect(toggle(page, '散步')).toBeChecked();
    expect(attempts).toBe(2);
    expect(reads).toBe(1);
  } finally { wait.release(); }
});

async function expectConfirmationFooter(dialog, message) {
  await expect(dialog.getByRole('button')).toHaveText(['取消', '确定']);
  const prompt = dialog.getByText(message, { exact: true });
  const [panel, title, cancel, submit] = await Promise.all([
    dialog, prompt, dialog.getByRole('button', { name: '取消', exact: true }),
    dialog.getByRole('button', { name: '确定', exact: true }),
  ].map(part => part.boundingBox()));
  expect(cancel.y).toBeGreaterThanOrEqual(title.y + title.height);
  expect(Math.abs(cancel.y - submit.y)).toBeLessThan(1);
  expect(submit.x).toBeGreaterThan(cancel.x + cancel.width);
  expect(Math.abs(cancel.width - submit.width)).toBeLessThan(1);
  expect(cancel.x - panel.x).toBeGreaterThan(submit.width);
  expect(panel.x + panel.width - submit.x - submit.width).toBeCloseTo(spacing.detail, 0);
  expect(panel.y + panel.height - submit.y - submit.height).toBeCloseTo(spacing.detail, 0);
  await expect(dialog.locator('.confirmation-divider')).toHaveCount(0);
  for (const label of ['取消', '确定']) {
    const button = dialog.getByRole('button', { name: label, exact: true });
    const hit = await button.boundingBox();
    expect(hit.height).toBeGreaterThanOrEqual(spacing.controlMin);
    expect(hit.width).toBeGreaterThanOrEqual(spacing.controlMin);
    await expect(button).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    const rgb = await button.getByText(label, { exact: true }).evaluate(el =>
      getComputedStyle(el).color.match(/\d+/g).slice(0, 3).map(Number));
    expect(Math.max(...rgb) - Math.min(...rgb)).toBeLessThan(40);
  }
  expect(await prompt.evaluate(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getBoundingClientRect().height <= parseFloat(getComputedStyle(el).lineHeight) + 1;
  })).toBe(true);
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`分类确认按屏幕布局，切换或离开只收起当前弹层 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ colorScheme: theme });
    const badminton = { ...exercise[1], id: '9223372036854775705', dictLabel: '羽毛球', icon: 'mdi:badminton', color: '#526bdf', sortOrder: 5 };
    const items = [...exercise, badminton, ...Array.from({ length: 18 }, (_, index) => ({
      ...exercise[1], id: String(index + 100), dictLabel: '模拟分类' + index, sortOrder: index + 30,
    }))];
    await open(page, apiMock, {
      'GET /api/userDictData/query': request => new URL(request.url()).searchParams.get('dictType') === device.dictType
        ? ok({ items: [device], total: 1 }) : ok({ items, total: items.length }),
    });
    const first = page.getByRole('button', { name: '删除分类：羽毛球', exact: true });
    const second = page.getByRole('button', { name: '删除分类：跑步', exact: true });
    const dialogs = page.getByRole('dialog');
    await swipeCategory(page, '羽毛球');
    await first.click();
    await expect(dialogs).toHaveAccessibleName('删除羽毛球');
    if (width === 390) {
      await expect(dialogs).toContainText('删除「羽毛球」？无法撤销。');
      await expectPhoneConfirmation(dialogs);
    } else await expectConfirmationFooter(dialogs, '删除「羽毛球」？无法撤销。');
    await page.screenshot({ path: info.outputPath('category-first-confirm.png') });
    if (width === 390 && theme === 'dark') await dialogs.screenshot({ path: info.outputPath('popover.png') });
    if (width === 390) {
      await dialogs.getByRole('button', { name: '取消', exact: true }).click();
      await expect(dialogs).toHaveCount(0);
    }
    await swipeCategory(page, '跑步');
    await expect(first).toHaveCount(0);
    await expect(second).toBeInViewport({ ratio: 1 });
    const name = row(page, '跑步').locator('.category-name');
    const [nameBox, itemBox] = await Promise.all([stableBox(name), row(page, '跑步').boundingBox()]);
    expect(nameBox.x - itemBox.x).toBeCloseTo(spacing.card, 0);
    expect((await second.boundingBox()).width).toBeGreaterThanOrEqual(spacing.controlMin);
    await page.screenshot({ path: info.outputPath('category-swipe.png') });
    await second.click();
    await expect(dialogs).toHaveCount(1);
    await expect(dialogs).toHaveAccessibleName('删除跑步');
    await expect(dialogs).toContainText('删除「跑步」？');
    await expect(dialogs).toBeInViewport({ ratio: 1 });
    if (width === 390) {
      await expect(dialogs).toContainText('删除「跑步」？无法撤销。');
      await expectPhoneConfirmation(dialogs);
    } else {
      await expectConfirmationFooter(dialogs, '删除「跑步」？无法撤销。');
      await expect.poll(async () => {
        const [panel, button] = await Promise.all([dialogs.boundingBox(), second.boundingBox()]);
        return Math.abs(panel.y + panel.height / 2 - button.y - button.height / 2) < 1
          && Math.abs(button.x - panel.x - panel.width) <= 5;
      }).toBe(true);
    }
    await page.screenshot({ path: info.outputPath('category-confirm.png') });
    if (width === 390) await page.locator('.modal-mask').click({ position: { x: 2, y: 2 } });
    else await page.getByText('运动分类', { exact: true }).filter({ visible: true }).click();
    await expect(dialogs).toHaveCount(0);
    await expect(second).toHaveCount(0);
    await swipeCategory(page, '跑步');
    await second.click();
    await expect(dialogs).toBeVisible();
    if (width === 390) await dialogs.getByRole('button', { name: '取消', exact: true }).click();
    else await second.click();
    await expect(dialogs).toHaveCount(0);
    await swipeCategory(page, '羽毛球');
    await first.click();
    await expect(dialogs).toBeVisible();
    if (width === 390) {
      await page.locator('.modal-mask').click({ position: { x: 2, y: 2 } });
      await expect(dialogs).toHaveCount(0);
    }
    await row(page, '平板支撑').locator('.category-name').hover();
    await page.mouse.wheel(0, 500);
    await expect(dialogs).toHaveCount(0);
    const last = page.getByRole('button', { name: '删除分类：模拟分类17', exact: true });
    await swipeCategory(page, '模拟分类17');
    await last.click();
    await expect(dialogs).toHaveAccessibleName('删除模拟分类17');
    await expect(dialogs).toBeInViewport({ ratio: 1 });
    if (width === 390) await dialogs.getByRole('button', { name: '取消', exact: true }).click();
    await page.getByRole('button', { name: '返回', exact: true }).click();
    await page.getByRole('button', { name: '设备分类', exact: true }).click();
    await expect(toggle(page, '模拟设备')).toBeChecked();
    await expect(dialogs).toHaveCount(0);
    await expect(page.locator('.navigation-title:visible')).toHaveText('设备分类');
  });
}

for (const [width, colorScheme] of [[390, 'light'], [768, 'dark']]) test(`运动分类按分钟计量只更新扩展属性，支持只读预设 ${width}`, async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width, height: 844 });
  await page.emulateMedia({ colorScheme });
  const writes = [];
  const root = { ...exercise[0], id: '9007199254741000', dictLabel: '走跑与户外', icon: 'mdi:hiking', color: '#1890ff' };
  const items = [{ ...exercise[0], parentId:root.id, isReadonly: 1 }, { ...exercise[1], parentId:root.id, extraData: '{"keep":7,"measureInMinutes":true}' }];
  await open(page, apiMock, {
    'GET /api/userDictType/dictTypeEnum': ok([{ value: 'exercise_type', label: '运动类型', maxLevel: 2 }]),
    'GET /api/exerciseRecord/types': ok([root, ...items]),
    'GET /api/userDictData/query': req => {
      const rows = new URL(req.url()).searchParams.get('parentId') === root.id ? items : [root];
      return ok({items:rows,total:rows.length});
    },
    'PUT /api/userDictData': request => {
      const patch = request.postDataJSON();
      writes.push(patch);
      Object.assign(items.find(item => item.id === patch.id),patch);
      return ok(true);
    },
  },root.dictLabel);
  await page.getByRole('button', { name: '管理' + root.dictLabel, exact: true }).click();
  const panel = page.getByRole('dialog', { name: '管理' + root.dictLabel, exact: true });
  await expect(toggle(panel, '散步')).toBeChecked();
  await panel.getByRole('button', { name: '编辑分类', exact: true }).click();
  const rootEditor = page.getByRole('dialog',{name:'编辑分类'});
  await expect(rootEditor).toBeVisible();
  await expect(rootEditor.getByRole('textbox', { name: '名称', exact: true })).toHaveValue(root.dictLabel);
  await expect(rootEditor.getByText('预设', { exact: true })).toBeVisible();
  await expect(rootEditor.getByText(/^(编辑|运动分类)$/)).toHaveCount(0);
  await waitForMotion(page);
  await page.screenshot({ path: info.outputPath('exercise-root.png') });
  await expect(rootEditor.getByRole('switch',{name:'按分钟计量'})).toHaveCount(0);
  await rootEditor.getByRole('button',{name:'取消',exact:true}).click();
  await panel.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(panel).toHaveCount(0);
  for (const item of items) {
    const edit = page.getByRole('button', { name: '查看分类' + item.dictLabel, exact: true });
    await edit.click();
    const dialog = page.getByRole('dialog', { name: '编辑分类' });
    const minutes = dialog.getByRole('switch', { name: '按分钟计量', exact: true });
    await expect(minutes).toBeChecked({ checked: !item.isReadonly });
    const enabled = dialog.getByRole('switch', { name: '启用分类', exact: true });
    const [minutesBox, enabledBox] = await Promise.all([stableBox(minutes), stableBox(enabled)]);
    expect(minutesBox.x).toBeCloseTo(enabledBox.x, 0);
    expect(minutesBox.y + minutesBox.height).toBeLessThanOrEqual(enabledBox.y);
    if (item.isReadonly) {
      await expect(dialog.getByText('只读', { exact: true })).toBeVisible();
      await expect(dialog.getByRole('button', { name: '图标和颜色', exact: true })).toHaveCount(0);
    }
    await minutes.click();
    await waitForMotion(page);
    await page.screenshot({ path: info.outputPath(item.id + '.png') });
    await dialog.getByRole('button', { name: '保存', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await edit.click();
    await expect(minutes).toBeChecked({ checked: !!item.isReadonly });
    await dialog.getByRole('button', { name: '取消', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  }
  expect(writes).toEqual([
    { id: items[0].id, extraData: '{"measureInMinutes":true}' },
    { id: items[1].id, extraData: '{"keep":7,"measureInMinutes":false}' },
  ]);
});

for (const [width, height, colorScheme] of [[440, 790, 'light'], [320, 568, 'dark']]) {
  pixelTest(`按分钟计量说明反复点击不叠加遮罩或修改草稿 ${width} ${colorScheme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme });
    const root = { ...exercise[0], id: '9007199254741000', dictLabel: '走跑与户外', icon: 'mdi:hiking', color: '#1890ff' };
    const climb = { ...root, id: '9007199254741005', parentId: root.id, dictLabel: '爬楼梯', icon: 'svg:uphill-walk', extraData: '{"measureInMinutes":true}' };
    const items = [{ ...exercise[0], parentId: root.id }, climb];
    await open(page, apiMock, {
      'GET /api/userDictType/dictTypeEnum': ok([{ value: 'exercise_type', label: '运动类型', maxLevel: 2 }]),
      'GET /api/exerciseRecord/types': ok([root, ...items]),
      'GET /api/userDictData/query': request => {
        const rows = new URL(request.url()).searchParams.get('parentId') === root.id ? items : [root];
        return ok({ items: rows, total: rows.length });
      },
    }, root.dictLabel);
    const edit = page.getByRole('button', { name: '查看分类爬楼梯', exact: true });
    const dialog = page.getByRole('dialog', { name: '编辑分类', exact: true });
    const help = dialog.getByRole('button', { name: '按分钟计量说明', exact: true });
    const hint = dialog.getByText('在时迹中添加这项运动时，数量默认填入时迹的总分钟数，可修改。', { exact: true });
    const name = dialog.getByRole('textbox', { name: '名称', exact: true });
    const minutes = dialog.getByRole('switch', { name: '按分钟计量', exact: true });
    const enabled = dialog.getByRole('switch', { name: '启用分类', exact: true });
    await edit.click();
    await expect(name).toHaveValue(climb.dictLabel);
    await expect(help).toHaveAttribute('aria-expanded', 'false');
    await expect(hint).toHaveCount(0);
    await waitForMotion(page);
    // 只比较远离弹窗及其阴影的页面顶部，检查实际绘制的遮罩是否加深。
    const background = () => page.screenshot({ clip: { x: 0, y: 0, width, height: spacing.inline } });
    const before = await background();
    const collapsed = await stableBox(dialog);
    for (const expanded of [true, false, true, false, true]) {
      await help.click();
      await expect(help).toHaveAttribute('aria-expanded', String(expanded));
      if (expanded) await expect(hint).toBeInViewport({ ratio: 1 });
      else await expect(hint).toHaveCount(0);
      await waitForMotion(page);
      await expect(page.getByRole('dialog')).toHaveCount(1);
      await expect(minutes).toBeChecked();
      await expect(enabled).toBeChecked();
      expect((await background()).equals(before), '点击问号后背景应保持不变').toBe(true);
      if (!expanded) expect(await stableBox(dialog)).toEqual(collapsed);
    }
    await expect(dialog.getByRole('button', { name: '保存', exact: true })).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath('exercise-help.png') });
    await name.fill('爬楼梯训练');
    await help.click();
    await expect(hint).toHaveCount(0);
    await expect(name).toHaveValue('爬楼梯训练');
    await help.click();
    await expect(hint).toBeVisible();
    await dialog.getByRole('button', { name: '取消', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await edit.click();
    await expect(name).toHaveValue(climb.dictLabel);
    await expect(help).toHaveAttribute('aria-expanded', 'false');
    await expect(hint).toHaveCount(0);
  });
}

test('小屏运动子分类保留较长的父分类名称和只读状态', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const root = { ...exercise[0], id: '9007199254741000', dictLabel: '户外徒步、越野跑与长距离耐力训练' };
  const child = { ...exercise[0], parentId: root.id, isReadonly: 1 };
  await open(page, apiMock, {
    'GET /api/userDictType/dictTypeEnum': ok([{ value: 'exercise_type', label: '运动类型', maxLevel: 2 }]),
    'GET /api/exerciseRecord/types': ok([root, child]),
    'GET /api/userDictData/query': request => {
      const parent = new URL(request.url()).searchParams.get('parentId');
      return ok({ items: [parent ? child : root], total: 1 });
    },
  }, root.dictLabel);
  await page.getByRole('button', { name: '查看分类散步', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '编辑分类', exact: true });
  await expect(dialog.getByRole('textbox', { name: '名称', exact: true })).toHaveValue(child.dictLabel);
  const parentLabel = dialog.locator('.form-field-label').filter({ hasText: root.dictLabel });
  const readonlyBadge = dialog.locator('.category-badge');
  await expect(parentLabel).toBeVisible();
  await expect(readonlyBadge).toHaveText('只读');
  await waitForMotion(page);
  await page.screenshot({ path: info.outputPath('long-parent.png') });
  const save = dialog.getByRole('button', { name: '保存', exact: true });
  // 对齐的是标签底色的外缘，文本自身还带有左右内边距。
  const [name, badge, action] = await Promise.all([parentLabel, readonlyBadge, save].map(control => stableBox(control)));
  expect(name.x + name.width).toBeLessThanOrEqual(badge.x);
  expect(badge.x + badge.width).toBeCloseTo(action.x + action.width, 0);
  await expect(save).toBeInViewport({ ratio: 1 });
});

test('运动分类筛选后新增按全部状态的末页追加，读取失败可重试且不重复写入', async ({ page, apiMock }) => {
  const writes = [], pages = [];
  const items = [...exercise, ...Array.from({ length: 58 }, (_, i) => ({
    ...exercise[1], id: String(100 + i), dictLabel: '停用分类' + i, isEnabled: 0, sortOrder: 1000 + i,
  }))];
  let fail = true;
  await open(page, apiMock, {
    'GET /api/userDictData/query': request => {
      const params = new URL(request.url()).searchParams;
      const status = params.get('isEnabled');
      const pageNumber = Number(params.get('page')), size = Number(params.get('pageSize'));
      const all = items.filter(row => status === null || String(row.isEnabled) === status);
      if (!status) pages.push(pageNumber);
      if (pageNumber === 3 && fail) {
        fail = false;
        return { json: { code: 1, message: '模拟末页读取失败', data: null } };
      }
      return ok({ items: all.slice((pageNumber - 1) * size, pageNumber * size), total: all.length });
    },
    'POST /api/userDictData': request => {
      const body = request.postDataJSON();
      writes.push(body);
      items.push({ ...body, id: '999' });
      return ok(true);
    },
  });
  await page.getByRole('button', { name: '筛选运动分类' }).click();
  const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
  await sheet.getByRole('button', { name: '已启用' }).click();
  await sheet.getByRole('button', { name: '确定' }).click();
  await expect(page.locator('.categories-page .category-name')).toHaveText(['散步', '跑步', '平板支撑']);
  await page.getByRole('button', { name: '新增分类' }).click();
  const editor = page.getByRole('dialog', { name: '新增分类' });
  const name = editor.getByRole('textbox', { name: '名称', exact: true });
  await name.fill('攀岩');
  await expect(editor.getByText('排序', { exact: true })).toHaveCount(0);
  const save = editor.getByRole('button', { name: '保存' });
  await save.click();
  await expect(editor.getByRole('alert')).toHaveText('模拟末页读取失败');
  await expect(name).toHaveValue('攀岩');
  expect(writes).toEqual([]);
  await save.click();
  await expect(editor).toHaveCount(0);
  await expect(page.locator('.categories-page .category-name')).toHaveText(['散步', '跑步', '平板支撑', '攀岩']);
  expect(pages).toEqual([1, 1, 3, 1, 3]);
  expect(writes).toEqual([expect.objectContaining({ dictType: 'exercise_type', dictLabel: '攀岩', sortOrder: 1067 })]);
  expect(writes[0]).not.toHaveProperty('dictValue');
  expect(writes[0]).not.toHaveProperty('remark');
});

test('分类总数未知时新增继续读到空页，不因短页漏掉最后一项', async ({ page, apiMock }) => {
  const writes = [], reads = [];
  const pages = [exercise, [{ ...device, dictLabel: '攀岩', dictType: 'exercise_type', sortOrder: 345 }], []];
  await open(page, apiMock, {
    'GET /api/userDictData/query': request => {
      const number = Number(new URL(request.url()).searchParams.get('page'));
      reads.push(number);
      return ok({ items: pages[number - 1], total: null });
    },
    'POST /api/userDictData': request => {
      writes.push(request.postDataJSON());
      return ok(true);
    },
  });
  await page.getByRole('button', { name: '新增分类' }).click();
  const editor = page.getByRole('dialog', { name: '新增分类' });
  await editor.getByRole('textbox', { name: '名称', exact: true }).fill('游泳');
  await editor.getByRole('button', { name: '保存' }).click();
  await expect(editor).toHaveCount(0);
  expect(writes).toEqual([expect.objectContaining({ dictLabel: '游泳', sortOrder: 355 })]);
  expect(reads).toEqual([1, 2, 3, 1]);
});

const { selectOption } = require('./support/select-option');
const { chooseCategory } = require('./support/category-field');
const { waitForMotion } = require('./support/motion');
const { expectPageAlignment } = require('./support/geometry');
const { expectSavePill, expectSaveSpinner } = require('./support/save-pill');
const { test, expect } = require('./support/test');
const { setup, id } = require('./qa-records-fixtures');
const { selectCalendarDate } = require('./calendar');
const spacing = require('../../src/styles/spacing.json');
const { roles } = require('../../src/styles/typography.json');

const entries = [{ menuId: 'member', path: '/membership', title: '订阅' }];
async function checkEditorLayout(editor, theme) {
  const fields = editor.locator('.form-field-input, .provider-trigger');
  await expect(fields).toHaveCount(9);
  for (const field of await fields.all()) {
    await expect(field).toHaveCSS('border-radius', '12px');
  }
  const cancel = editor.getByRole('button', { name: '取消', exact: true });
  const save = editor.getByRole('button', { name: '保存', exact: true });
  const secondary = cancel.locator('.mobile-button-pill-surface');
  await expect(secondary).toHaveCSS('background-color', theme === 'dark' ? 'rgb(41, 43, 48)' : 'rgb(252, 252, 252)');
  await expect(secondary).toHaveCSS('border-left-width', '1px');
  await expect(secondary).toHaveCSS('border-radius', '24px');
  await expect(cancel.getByText('取消', { exact: true })).toHaveCSS('color', theme === 'dark' ? 'rgb(245, 245, 247)' : 'rgb(22, 22, 25)');
  const surface = save.locator('.mobile-button-pill-surface');
  await expectSavePill(save, theme === 'dark');
  for (const button of [cancel, save]) {
    await expect(button.locator('.mobile-button-label')).toHaveCSS('font-size', `${roles.title.size}px`);
    await expect(button).toBeInViewport({ ratio: 1 });
  }
  await expectPageAlignment(editor, editor.locator('.ui-field-row').first(), save);
  const [left, right] = await Promise.all([cancel.boundingBox(), save.boundingBox()]);
  expect(left).toMatchObject({ y: right.y, width: right.width, height: right.height });
  expect(left.x + left.width).toBeLessThan(right.x);
  expect(right.width).toBeGreaterThanOrEqual(spacing.modalActionMin + spacing.overlayBlock);
  expect(right.height).toBeGreaterThanOrEqual(spacing.controlMin);
  const [pill, cancelPill] = await Promise.all([surface.boundingBox(), secondary.boundingBox()]);
  expect(pill).toEqual(right);
  expect(cancelPill).toEqual(left);
}

async function checkCancelHover(editor, theme) {
  const cancel = editor.getByRole('button', { name: '取消', exact: true });
  const surface = cancel.locator('.mobile-button-pill-surface');
  const before = await surface.boundingBox();
  const normal = await surface.evaluate(el => getComputedStyle(el).backgroundColor);
  const hover = theme === 'dark' ? 'rgb(55, 57, 63)' : 'rgb(243, 243, 243)';
  for (const position of [{ x: 40, y: 22 }, { x: 6, y: 22 }]) {
    await cancel.hover({ position });
    await expect(surface).toHaveCSS('background-color', hover);
    expect(await surface.boundingBox()).toEqual(before);
    await editor.page().mouse.move(1, 1);
    await expect(surface).toHaveCSS('background-color', normal);
  }
}

test('只改备注时保留其他端更新的价格、手填月均、平台和到期日', async ({ page }) => {
  const state = await setup(page);
  Object.assign(state.members[0], { monthlyAmount: 18, remark: '旧备注' });
  await page.route('**/api/membership/providers', route => route.fulfill({ json: { code: 0, data: [] } }));
  await page.goto('/#/pages/member/index');
  await page.reload();
  await page.getByRole('button', { name: '编辑订阅：模拟会员', exact: true }).click();
  const editor = page.getByRole('region', { name: '编辑订阅', exact: true });
  await expect(editor.getByRole('textbox', { name: '备注' })).toHaveValue('旧备注');
  await editor.getByRole('button', { name: '删除订阅', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: '删除订阅', exact: true });
  await expect(confirmation).toContainText('模拟会员');
  await expect(confirmation).toContainText('平台续费设置不会改变');
  await confirmation.getByRole('button', { name: '取消', exact: true }).click();
  await expect(confirmation).toBeHidden();
  const latest = { price: 60, monthlyAmount: 30, providerId: '9007199254740993', expiryDate: '2027-11-01' };
  Object.assign(state.members[0], latest);
  await editor.locator('input[aria-label="价格"]').fill('20.00');
  await editor.getByRole('textbox', { name: '备注' }).fill('新备注');
  await expect(editor.locator('input[aria-label="当前月均"]')).toHaveValue('18');
  await editor.getByRole('button', { name: '保存', exact: true }).click();
  await expect(editor).toHaveCount(0);
  expect(state.writes.filter(w => w.path === '/api/membership').at(-1).body).toEqual({ id, remark: '新备注' });
  expect(state.members[0]).toMatchObject(latest);

  await page.getByRole('button', { name: '编辑订阅：模拟会员', exact: true }).click();
  await editor.getByRole('button', { name: '开通日期', exact: true }).click();
  await page.getByRole('dialog', { name: '开通日期日历', exact: true }).getByRole('button', { name: '清除', exact: true }).click();
  await editor.locator('input[aria-label="价格"]').fill('');
  await editor.locator('input[aria-label="当前月均"]').fill('0');
  await editor.getByRole('textbox', { name: '备注' }).fill('');
  await editor.getByRole('button', { name: '保存', exact: true }).click();
  await expect(editor).toHaveCount(0);
  expect(state.writes.filter(w => w.path === '/api/membership').at(-1).body).toEqual({
    id, startDate: null, price: null, monthlyAmount: 0, remark: null,
  });
  expect(state.members[0].expiryDate).toBe(latest.expiryDate);
});

for (const width of [320, 390, 768, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`订阅紧凑表单 ${width} ${theme}`, async ({ page }) => {
      const viewport = { width, height: width === 768 ? 1024 : width === 320 ? 740 : 844 };
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme: theme });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const state = await setup(page);
      state.members[0] = { ...state.members[0], isPinned: 1, startDate: '2026-01-31', expiryDate: '2026-03-31', monthlyAmount: 18, remark: '模拟备注，保存失败后必须保留', color: '#722ed1' };
      await page.route('**/api/membership/providers', route => route.fulfill({ json: { code: 0, data: [] } }));
      await page.route('**/api/quick-nav/candidates?client=mobile', route => route.fulfill({ json: { code: 0, data: entries } }));
      await page.route('**/api/menu/preferences?client=mobile', route => route.fulfill({ json: { code: 0, data: { menus: entries.map(e => ({ id: e.menuId, title: e.title, children: [] })), hiddenMenuIds: [] } } }));
      await page.locator('uni-tabbar').getByText('全部', { exact: true }).click();
      await page.getByRole('button', { name: '订阅', exact: true }).click();
      await page.getByRole('button', { name: '编辑订阅：模拟会员', exact: true }).click();
      const dialog = page.getByRole('region', { name: '编辑订阅', exact: true });
      await expect(dialog.locator('.navigation-title')).toHaveText('编辑订阅');
      const note = dialog.getByRole('textbox', { name: '备注', exact: true });
      const pin = dialog.getByRole('switch', { name: '固定到首页', exact: true });
      await expect(pin).toHaveAttribute('aria-checked', 'true');
      const renew = dialog.getByRole('switch', { name: '是否自动续费', exact: true });
      await expect(dialog.getByRole('button', { name: '到期日期', exact: true })).toHaveText('2026-03-31');
      await expect(note).toHaveValue('模拟备注，保存失败后必须保留');
      await expect(renew).toHaveAttribute('aria-checked', 'true');
      await expect(dialog.getByText('颜色', { exact: true })).toHaveCount(0);
      await expect(dialog.locator('.form-field-picker-arrow')).toHaveCount(0);
      await expect(dialog.locator('.ui-field-row').first()).toBeVisible();
      await waitForMotion(page);
      const geometry = await dialog.evaluate(el => ({
        formHeight: el.querySelector('.form-field-textarea').getBoundingClientRect().bottom
          - el.querySelector('.ui-field-row').getBoundingClientRect().top
          + el.querySelector('.record-edit-footer').getBoundingClientRect().height,
        overflow: el.scrollWidth > el.clientWidth,
        rows: [...el.querySelectorAll('.ui-field-row')].map(row => [...row.children].map(field => field.getBoundingClientRect().toJSON())),
        buttons: [...el.querySelectorAll('[role="button"], [role="switch"]')].map(button => button.getBoundingClientRect().toJSON()),
      }));
      expect(geometry.overflow).toBe(false);
      expect(geometry.formHeight).toBeLessThan(660);
      for (const [left, right] of geometry.rows) {
        expect(Math.abs(left.y - right.y)).toBeLessThan(1);
        expect(Math.abs(left.width - right.width)).toBeLessThan(1);
      }
      for (const button of geometry.buttons) {
        expect(button.width).toBeGreaterThanOrEqual(44);
        expect(button.height).toBeGreaterThanOrEqual(44);
      }
      await expect(note).toBeInViewport({ ratio: 1 });
      await checkEditorLayout(dialog, theme);
      await page.screenshot({ path: `artifacts/member-compact/${width}-${theme}-edit.png` });
      await expect(dialog.getByRole('button', { name: /^(1月|1季度|半年|1年)$/ })).toHaveCount(0);
      await selectCalendarDate(page, dialog.getByRole('button', { name: '到期日期', exact: true }), '2026-02-25');
      await expect(dialog.locator('.calendar-trigger[aria-label="到期日期"]')).toContainText('2026-02-25');
      const editMonthly = dialog.locator('input[aria-label="当前月均"]');
      await expect(editMonthly).toHaveValue('18');
      await dialog.locator('input[aria-label="价格"]').fill('25');
      await expect(editMonthly).toHaveValue('25.00');
      await editMonthly.fill('22');
      await dialog.locator('input[aria-label="价格"]').focus();
      await renew.click();
      await expect(pin).toHaveAttribute('aria-checked', 'true');
      await pin.click();
      await expect(renew).toHaveAttribute('aria-checked', 'false');
      await note.fill('模拟备注修改');
      state.fail = true;
      const save = dialog.getByRole('button', { name: '保存', exact: true });
      let releaseSave;
      const pendingSave = new Promise(resolve => { releaseSave = resolve; });
      await page.route('**/api/membership', async route => {
        await pendingSave;
        await route.fallback();
      }, { times: 1 });
      try {
        await save.click();
        await expectSaveSpinner(save, theme === 'dark');
      } finally {
        releaseSave();
      }
      await expect(dialog.getByRole('alert')).toHaveText('模拟保存失败');
      await expect(note).toHaveValue('模拟备注修改');
      await expect(editMonthly).toHaveValue('22');
      await expect(pin).toHaveAttribute('aria-checked', 'false');
      await expect(renew).toHaveAttribute('aria-checked', 'false');
      state.fail = false;
      await dialog.getByRole('button', { name: '保存', exact: true }).click();
      await expect(dialog).toHaveCount(0);
      expect(state.writes.filter(w => w.path === '/api/membership').at(-1).body).toEqual({
        id, remark: '模拟备注修改', autoRenew: 0, isPinned: 0, expiryDate: '2026-02-25', price: 25, monthlyAmount: 22,
      });
      expect(state.members[0].color).toBe('#722ed1');
      await page.getByRole('button', { name: '新增订阅', exact: true }).click();
      const create = page.getByRole('region', { name: '新增订阅', exact: true });
      await expect(create.locator('.navigation-title')).toHaveText('新增');
      await expect(create.getByRole('button', { name: /^(1月|1季度|半年|1年)$/ })).toHaveCount(0);
      const background = theme === 'dark' ? 'rgb(39, 42, 48)' : 'rgb(242, 244, 247)';
      await expect(create.getByRole('button', { name: '选择会员平台', exact: true })).toHaveCSS('background-color', background);
      await expect(create.locator('.form-field-input').first()).toHaveCSS('background-color', background);
      await expect(create.locator('.form-field-textarea')).toHaveCSS('background-color', background);
      await expect(create.getByRole('textbox', { name: '备注', exact: true })).toHaveValue('');
      await expect(create.getByRole('switch', { name: '是否自动续费', exact: true })).toHaveAttribute('aria-checked', 'false');
      await expect(create.getByRole('switch', { name: '固定到首页', exact: true })).toHaveAttribute('aria-checked', 'false');
      await expect(create.locator('.ui-field-row .form-field-label')).toHaveText([
        '分类', '平台', '开通日期', '价格', '计费周期', '到期日期', '当前月均', '是否自动续费', '固定到首页',
      ]);
      await expect(create.getByRole('button', { name: '选择会员平台', exact: true })).toBeEnabled();
      await expect(create.getByRole('button', { name: '分类', exact: true })).toContainText('AI');
      await chooseCategory(page, '分类', '视频');
      await waitForMotion(page);
      await checkEditorLayout(create, theme);
      await page.screenshot({ path: `artifacts/member-compact/${width}-${theme}-create.png` });
      await checkCancelHover(create, theme);
      if (width === 768) {
        for (const size of [{ width: 1024, height: 768 }, { width: 507, height: 768 }, viewport]) {
          await page.setViewportSize(size);
          await checkEditorLayout(create, theme);
        }
      }
      const price = create.locator('input[aria-label="价格"]');
      const monthly = create.locator('input[aria-label="当前月均"]');
      const amountHints = create.getByText('¥ 0.00', { exact: true }).filter({ visible: true });
      await expect(amountHints).toHaveCount(2);
      const start = create.getByRole('button', { name: '开通日期', exact: true });
      const expiry = create.getByRole('button', { name: '到期日期', exact: true });
      await selectCalendarDate(page, start, '2028-01-31');
      await expect(expiry).toHaveText('2028-02-29');
      await price.fill('100');
      await expect(monthly).toHaveValue('100.00');
      await expect(amountHints).toHaveCount(0);
      for (const [label, date, amount] of [
        ['两月', '2028-03-31', '50.00'],
        ['两年', '2030-01-31', '4.17'],
        ['三年', '2031-01-31', '2.78'],
        ['五年', '2033-01-31', '1.67'],
      ]) {
        await selectOption(page, create, '计费周期', label);
        await expect(expiry).toHaveText(date);
        await expect(monthly).toHaveValue(amount);
      }
      await selectOption(page, create, '计费周期', '季');
      await expect(expiry).toHaveText('2028-04-30');
      await expect(monthly).toHaveValue('33.33');
      await waitForMotion(page);
      await page.screenshot({ path: `artifacts/member-compact/${width}-${theme}-quarter.png` });
      await price.clear();
      await expect(monthly).toHaveValue('');
      await expect(amountHints).toHaveCount(2);
      await price.fill('100');
      await expect(monthly).toHaveValue('33.33');
      await expect(expiry).toHaveText('2028-04-30');
      await page.getByRole('button', { name: '保存', exact: true }).click();
      await expect(page.getByRole('alert')).toHaveText('请输入会员名称和到期日期');
      for (const label of ['开通日期', '到期日期']) {
        const trigger = create.getByRole('button', { name: label, exact: true });
        await trigger.click();
        const calendar = page.getByRole('dialog', { name: label + '日历', exact: true });
        await expect(calendar.getByRole('button', { name: '选择月份', exact: true })).toBeVisible();
        await expect(calendar.getByText(label, { exact: true })).toHaveCount(0);
        await calendar.getByRole('button', { name: '今天', exact: true }).click();
        await expect(calendar).toHaveCount(0);
        await expect(trigger).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
      }
      await selectCalendarDate(page, start, '2028-11-30');
      await expect(expiry).toHaveText('2029-02-28');
      await create.getByRole('textbox', { name: '名称', exact: true }).fill('模拟季卡');
      await create.getByRole('button', { name: '保存', exact: true }).click();
      await expect(create).toHaveCount(0);
      expect(state.writes.filter(w => w.path === '/api/membership').at(-1).body).toMatchObject({
        name: '模拟季卡', category: 'video', isPinned: 0, price: 100, billingCycle: 'quarter', monthlyAmount: 33.33,
        startDate: '2028-11-30', expiryDate: '2029-02-28',
      });
      expect(errors).toEqual([]);
    });
  }
}

test('切换终生订阅后保存并回显，切回年付恢复日期和月均', async ({ page, apiMock }) => {
  const member = {
    id, name: '模拟会员', category: 'AI', status: 'active', billingCycle: 'month',
    startDate: '2026-10-01', expiryDate: '2026-11-01', remainingDays: '31',
    price: 120, monthlyAmount: 120, autoRenew: 1, isPinned: 0,
  };
  const ok = data => ({ json: { code: 0, message: null, data } });
  const writes = [];
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'member-cycle-fixture'));
  apiMock({
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/membership/list': () => ok([member]),
    'GET /api/membership/stats': () => ok({ activeCount: 1, expiringCount: 0, renewingCount: 0, expiredCount: 0,
      expiringThisMonthCount: 0, renewingThisMonthCount: 0, monthlyAmount: member.monthlyAmount }),
    'GET /api/membership/providers': ok([]),
    'PUT /api/membership': request => {
      const patch = request.postDataJSON();
      writes.push(patch);
      return ok(Object.assign(member, patch, { remainingDays: null }));
    },
  });
  await page.goto('/#/pages/member/index');
  const card = page.getByRole('button', { name: '编辑订阅：模拟会员', exact: true });
  await card.click();
  const editor = page.getByRole('region', { name: '编辑订阅', exact: true });
  await selectOption(page, editor, '计费周期', '终生');
  await expect(editor.getByText('到期日期', { exact: true })).toHaveCount(0);
  await expect(editor.getByText('当前月均', { exact: true })).toHaveCount(0);
  await expect(editor.getByRole('switch', { name: '是否自动续费' })).toHaveCount(0);
  await expect(editor.getByRole('switch', { name: '固定到首页' })).toBeVisible();
  await waitForMotion(page);
  await page.screenshot({ path: 'artifacts/member-compact/lifetime-edit.png' });
  await editor.getByRole('button', { name: '保存', exact: true }).click();
  await expect(card).toContainText('终生有效');
  await expect(card).toContainText('一次性支付 ¥120.00');
  await expect(card).not.toContainText(/到期|月均|剩|自动续费/);
  expect(writes).toEqual([{ id, billingCycle: 'lifetime', expiryDate: null, monthlyAmount: 0, autoRenew: 0 }]);
  await waitForMotion(page);
  await page.screenshot({ path: 'artifacts/member-compact/lifetime-list.png' });
  await card.click();
  await expect(editor.locator('uni-picker[aria-label="计费周期"]')).toContainText('终生', { useInnerText: true });
  await selectOption(page, editor, '计费周期', '年');
  await expect(editor.getByRole('button', { name: '到期日期' })).toHaveText('2027-10-01');
  await expect(editor.locator('input[aria-label="当前月均"]')).toHaveValue('10.00');
  await expect(editor.getByRole('switch', { name: '是否自动续费' })).toHaveAttribute('aria-checked', 'false');
});

const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');
const { stableBox } = require('./support/geometry');
const { swipeCategory } = require('./support/category-field');
const spacing = require('../../src/styles/spacing.json');

const ok = data => ({ json: { code: 0, message: null, data } });
const categories = [
  ['餐饮美食', 'mdi:food', '#ed8000'],
  ['交通出行', 'mdi:bus', '#2563eb'],
  ['住房物业', 'mdi:home', '#be773e'],
  ['充值缴费', 'mdi:phone', '#0399b9'],
  ['购物', 'mdi:cart', '#ed216b'],
  ['工作', 'lucide:briefcase-business', '#536888'],
  ['教育培训', 'mdi:school', '#594bee'],
  ['生活服务', 'mdi:tools', '#099c93'],
  ['服饰装扮', 'lucide:shirt', '#be4caa'],
  ['医疗健康', 'mdi:medical-bag', '#ef5454'],
  ['人情往来', 'mdi:gift', '#ef8151'],
  ['休闲娱乐', 'mdi:movie', '#9770e5'],
  ['旅行度假', 'mdi:airplane', '#2586bd'],
  ['这是用于验证长名称换行与按钮对齐的个人支出分类', '', '#50afad'],
].map(([dictLabel, icon, color], index) => ({
  id: String(100 + index), dictType: 'exp_type', dictLabel, icon, color, dictValue: 'fixture-' + index,
  sortOrder: index * 10, isEnabled: index === 5 || index === 8 ? 0 : 1, preset: index < 3,
  isReadonly: index === 0 ? 1 : 0,
}));

async function openExpenses(page, apiMock, handlers = {}) {
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'mobile-category-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: ['user'] }),
    'GET /api/menu/all': ok([{ id: '1508', path: '/my-hub/exercise/category-config', meta: { title: '通用分类' } }]),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/userDictType/dictTypeEnum': ok([{ value: 'exp_type', label: '支出类型', maxLevel: 1 }]),
    'GET /api/userDictData/query': ok({ items: categories, total: categories.length }),
    ...handlers,
  });
  await page.goto('/#/pages/records/categories?dictType=exp_type');
}
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const toggle = (scope, name) => scope.getByRole('switch', { name: '启用分类：' + name, exact: true });

test.describe('支出分类触屏操作', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test('左滑只露出操作，纵向滚动和取消均不写入', async ({ page, apiMock }, info) => {
    await openExpenses(page, apiMock);
    const remove = button(page, '删除分类：购物');
    const edit = button(page, '编辑分类：购物');
    await expect(edit).toBeVisible();
    await waitForMotion(page);
    await swipeCategory(page, '餐饮美食');
    await expect(page.getByRole('button', { name: /^(删除|停用)分类/ })).toHaveCount(0);
    await swipeCategory(page, '购物', -16);
    await waitForMotion(page);
    await expect(remove).toHaveCount(0);
    await swipeCategory(page, '购物');
    await expect(remove).toBeEnabled();
    await waitForMotion(page);
    // 操作按钮在拖动中就已挂载，前景行完全滑开后才能点到整块删除区域。
    const row = page.locator('.category-row').filter({ has: remove });
    const [front, action] = await Promise.all([stableBox(row.locator('.category-front')), stableBox(remove)]);
    expect(front.x + front.width).toBeCloseTo(action.x, 0);
    await expect(remove).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath('swipe.png') });
    await remove.tap();
    const dialog = page.getByRole('dialog', { name: '删除购物', exact: true });
    await expect(dialog).toBeInViewport({ ratio: 1 });
    await expect(dialog).toContainText('删除「购物」？无法撤销。');
    await page.screenshot({ path: info.outputPath('confirm.png') });
    await button(dialog, '取消').tap();
    await expect(remove).toHaveCount(0);
    await swipeCategory(page, '交通出行');
    const hide = button(page, '停用分类：交通出行');
    await expect(hide).toBeEnabled();
    await expect(button(page, '删除分类：交通出行')).toHaveCount(0);
    const before = await stableBox(edit);
    await swipeCategory(page, '教育培训', -15, -144);
    await expect.poll(async () => (await edit.boundingBox()).y).toBeLessThan(before.y);
    await expect(hide).toHaveCount(0);
    await expect(toggle(page, '购物')).toBeChecked();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});

test('支出分类编辑失败保留输入，重试只更新当前行并保留滚动位置', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  const writes = [];
  let queries = 0;
  await openExpenses(page, apiMock, {
    'GET /api/userDictData/query': () => {
      queries++;
      return ok({ items: categories, total: categories.length });
    },
    'PUT /api/userDictData': request => {
      writes.push(request.postDataJSON());
      return writes.length === 1 ? { json: { code: 1, message: '模拟保存失败', data: null } } : ok(true);
    },
  });
  const edit = button(page, '编辑分类：旅行度假');
  await expect(edit).toBeVisible();
  await waitForMotion(page);
  await edit.scrollIntoViewIfNeeded();
  const previous = await stableBox(edit);
  await edit.click();
  const editor = page.getByRole('dialog', { name: '编辑分类', exact: true });
  const name = editor.getByRole('textbox', { name: '名称', exact: true });
  const status = editor.getByRole('switch', { name: '启用分类', exact: true });
  await name.fill('出行度假');
  await status.click();
  expect(writes).toEqual([]);
  await button(editor, '保存').click();
  await expect(editor.getByRole('alert')).toHaveText('模拟保存失败');
  await expect(name).toHaveValue('出行度假');
  await expect(status).not.toBeChecked();
  await button(editor, '保存').click();
  await expect(editor).toHaveCount(0);
  await expect(toggle(page, '出行度假')).not.toBeChecked();
  await waitForMotion(page);
  expect((await stableBox(button(page, '编辑分类：出行度假'))).y).toBeCloseTo(previous.y, 0);
  const patch = { id: '112', dictLabel: '出行度假', isEnabled: 0 };
  expect(writes).toEqual([patch, patch]);
  expect(queries).toBe(1);
});

for (const width of [320, 390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`支出分类行内触控和编辑区 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 844 });
    await page.emulateMedia({ colorScheme: theme });
    const writes = [];
    await openExpenses(page, apiMock, {
      'PUT /api/userDictData': request => { writes.push(request.postDataJSON()); return ok(true); },
      'DELETE /api/userDictData/104': () => { writes.push('delete'); return ok(true); },
    });
    const editor = page.getByRole('dialog', { name: '编辑分类', exact: true });
    const readOnly = page.locator('.category-row').filter({ hasText: '餐饮美食' });
    await expect(toggle(page, '餐饮美食')).toBeChecked();
    await expect(readOnly.getByText('只读', { exact: true })).toBeVisible();
    await expect(readOnly.getByRole('button')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^(删除|停用)分类/ })).toHaveCount(0);
    await waitForMotion(page);
    await page.screenshot({ path: info.outputPath('expenses.png') });
    const edit = button(page, '编辑分类：购物');
    const [main, control, disabled] = await Promise.all([edit, toggle(page, '购物'), toggle(page, '工作')].map(el => stableBox(el)));
    expect(control.x).toBeCloseTo(disabled.x, 0);
    expect(main.x + main.width).toBeLessThan(control.x);
    expect(main.y + main.height / 2).toBeCloseTo(control.y + control.height / 2, 0);
    for (const hit of [main, control]) {
      expect(hit.width).toBeGreaterThanOrEqual(spacing.controlMin);
      expect(hit.height).toBeGreaterThanOrEqual(spacing.controlMin);
    }
    await readOnly.getByText('餐饮美食', { exact: true }).click();
    await expect(editor).toHaveCount(0);
    await toggle(page, '餐饮美食').click();
    await expect(toggle(page, '餐饮美食')).not.toBeChecked();
    await expect(toggle(page, '餐饮美食')).toHaveAttribute('aria-readonly', 'false');
    expect(writes).toEqual([{ id: '100', isEnabled: 0 }]);
    await expect(editor).toHaveCount(0);
    await button(page, '编辑分类：交通出行').press('Enter');
    await expect(editor).toBeVisible();
    await expect(button(editor, '删除')).toHaveCount(0);
    await button(editor, '取消').click();
    await expect(editor).toHaveCount(0);
    await edit.locator('.category-art').click();
    await expect(editor.getByRole('textbox', { name: '名称', exact: true })).toHaveValue('购物');
    await expect(editor.getByRole('switch', { name: '启用分类', exact: true })).toBeChecked();
    await waitForMotion(page);
    await page.screenshot({ path: info.outputPath('edit.png') });
    for (const label of ['上移分类', '下移分类', '删除', '取消', '保存']) {
      await expect(button(editor, label)).toBeInViewport({ ratio: 1 });
    }
    await button(editor, '删除').click();
    const confirm = editor.getByRole('dialog', { name: '删除', exact: true });
    await expect(confirm).toContainText('删除「购物」？无法撤销。');
    await expect(confirm).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath('confirm.png') });
    await button(confirm, '取消').click();
    await expect(confirm).toHaveCount(0);
    expect(writes).toHaveLength(1);
    await button(editor, '删除').click();
    await button(confirm, '确定').click();
    await expect(editor).toHaveCount(0);
    await expect(toggle(page, '购物')).toHaveCount(0);
    expect(writes).toEqual([{ id: '100', isEnabled: 0 }, 'delete']);
    const long = button(page, '编辑分类：' + categories.at(-1).dictLabel);
    await long.scrollIntoViewIfNeeded();
    const [text, lastSwitch] = await Promise.all([long.locator('.category-name'), toggle(page, categories.at(-1).dictLabel)].map(el => stableBox(el)));
    expect(text.x + text.width).toBeLessThan(lastSwitch.x);
    expect(lastSwitch.x).toBeCloseTo(control.x, 0);
    await page.screenshot({ path: info.outputPath('bottom.png') });
  });
}

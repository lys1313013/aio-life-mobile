const { test, expect } = require('./support/test');
const { openAppearance } = require('./support/category-field');
const { stableBox } = require('./support/geometry');
const { waitForMotion } = require('./support/motion');
const spacing = require('../../src/styles/spacing.json');
const iconNames = Object.keys(require('../../src/services/icons/catalog.generated.json').icons);
const id = '9223372036854775807';
const original = {
  id, parentId: null, userId: '9223372036854775806', name: '阅读与长篇写作',
  color: '#13579B', icon: 'custom:reading-symbol', description: '保留原有的分类说明。',
  isTrackTime: 1, isEnabled: 1, sortOrder: 20,
};
const ok = data => ({ json: { code: 0, message: null, data } });
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const field = (scope, name) => scope.getByRole('textbox', { name, exact: true });
const editor = page => page.getByRole('dialog', { name: '编辑分类', exact: true });

async function start(page, apiMock, admin = false) {
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'category-editor-fixture'));
  const state = { fail: false, writes: [], row: admin ? { ...original, userId: null, preset: true } : { ...original } };
  apiMock({
    'GET /api/user/info': ok({ id: original.userId, nickname: '模拟用户', roles: [admin ? 'admin' : 'user'] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    ['GET /api/timeTrackerCategory/' + (admin ? 'admin/list' : 'list')]: () => ok([{ ...state.row }]),
    ...(!admin ? { 'GET /api/timeTrackerCategory/hidden': ok([]) } : {}),
    ['PUT /api/timeTrackerCategory' + (admin ? '/admin/' + id : '')]: request => {
      const changes = request.postDataJSON();
      state.writes.push(changes);
      if (state.fail) return { json: { code: 1, message: '模拟保存失败', data: null } };
      Object.assign(state.row, changes);
      return ok(null);
    },
  });
  await page.goto('/#/pages/categories/index' + (admin ? '?admin=1' : ''));
  await button(page, '编辑分类：' + original.name).click();
  return state;
}

for (const width of [320, 390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`时迹个人分类直接编辑名称，外观和开关布局 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    await page.emulateMedia({ colorScheme: theme });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await start(page, apiMock);
    const dialog = editor(page);
    await expect(field(dialog, '分类名称')).toHaveValue(original.name);
    await expect(dialog.getByText(/^(编辑|新增|时迹分类|阅读与长篇写作)$/)).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: '分类描述', exact: true })).toHaveCount(0);
    await expect(dialog).not.toContainText(original.description);
    await expect(dialog).not.toContainText(original.icon);
    await expect(dialog.locator('textarea')).toHaveCount(0);
    await expect(dialog.getByText('排序', { exact: true })).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: /^(上移|下移)分类$/ })).toHaveCount(0);
    await expect(button(dialog, '保存')).toBeInViewport({ ratio: 1 });
    await waitForMotion(page);
    await expect(dialog).toHaveCSS('transform', 'none');
    const stats = dialog.getByRole('switch', { name: '显示时长统计卡', exact: true });
    const toggle = dialog.getByRole('switch', { name: '启用分类', exact: true });
    const [appearance, statsBox, hitBox, trackBox, save] = await Promise.all([
      button(dialog, '图标和颜色'), stats, toggle, toggle.locator('.mobile-switch-track'), button(dialog, '保存'),
    ].map(control => stableBox(control)));
    expect(appearance.y + appearance.height).toBeLessThanOrEqual(statsBox.y);
    expect(statsBox.x).toBeCloseTo(hitBox.x, 0);
    expect(statsBox.y + statsBox.height).toBeLessThanOrEqual(hitBox.y + 1);
    expect(hitBox.y + hitBox.height).toBeLessThanOrEqual(save.y);
    expect(hitBox.width).toBeGreaterThanOrEqual(spacing.controlMin);
    expect(hitBox.height).toBeGreaterThanOrEqual(spacing.controlMin);
    expect(trackBox.width).toBe(spacing.switchTrackWidth);
    expect(trackBox.height).toBe(spacing.switchTrackHeight);
    await expect(toggle.locator('.mobile-switch-track')).toHaveCSS('background-color', theme === 'dark' ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)');
    await expect(toggle.locator('.mobile-switch-thumb')).toHaveCSS('background-color', theme === 'dark' ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)');
    await page.screenshot({ path: info.outputPath('time-editor.png') });
    const picker = await openAppearance(page, dialog);
    await expect(picker.getByRole('button', { name: /^选择颜色 / })).toHaveCount(10);
    await button(picker, '自定义图标与颜色值').click();
    await expect(field(picker, '颜色值')).toHaveValue(original.color);
    await expect(field(picker, '图标代码')).toHaveValue(original.icon);
    await waitForMotion(page);
    await page.screenshot({ path: info.outputPath('time-custom.png') });
    await button(picker, '全部图标').click();
    await expect(picker.getByRole('button', { name: /^选择图标 / })).toHaveCount(iconNames.length);
    await waitForMotion(page);
    await expect(field(picker, '图标代码')).toBeInViewport({ ratio: 1 });
    await expect(field(picker, '颜色值')).toBeInViewport({ ratio: 1 });
    const [custom, apply] = await Promise.all([stableBox(field(picker, '颜色值')), stableBox(button(picker, '确定'))]);
    expect(custom.y + custom.height).toBeLessThanOrEqual(apply.y);
    await page.screenshot({ path: info.outputPath('time-icons.png') });
    await button(picker, '清除图标').click();
    await button(picker, '取消').click();
    await expect(picker).toHaveCount(0);
    await expect(button(dialog, '图标和颜色')).toContainText('自定义图标');
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(errors).toEqual([]);
  });
}

test('统一开关支持键盘切换且表单保留布尔契约', async ({ page, apiMock }) => {
  const state = await start(page, apiMock);
  const dialog = editor(page);
  const stats = dialog.getByRole('switch', { name: '显示时长统计卡', exact: true });
  const toggle = dialog.getByRole('switch', { name: '启用分类', exact: true });
  await stats.click();
  await expect(stats).toHaveAttribute('aria-checked', 'false');
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await stats.click();
  await expect(stats).toHaveAttribute('aria-checked', 'true');
  await toggle.focus();
  await expect(toggle).toBeFocused();
  await toggle.press('Space');
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await toggle.press('Enter');
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await button(dialog, '保存').click();
  await expect(dialog).toHaveCount(0);
  // 统计开关切回初值后不再提交，停用分类仍须显式提交数值 0。
  expect(state.writes).toEqual([{ id, isEnabled: 0 }]);
  expect(state.row).toEqual({ ...original, isEnabled: 0 });
});

test('时迹个人分类保留已有描述，支持全部图标、自定义外观、草稿和保存重试', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await start(page, apiMock);
  const dialog = editor(page);
  await button(dialog, '保存').click();
  await expect(dialog).toHaveCount(0);
  expect(state.writes).toEqual([{ id }]);
  expect(state.row).toEqual(original);
  await button(page, '编辑分类：' + original.name).click();
  const picker = await openAppearance(page, dialog);
  await button(picker, '全部图标').click();
  const lastIcon = button(picker, '选择图标 ' + iconNames.at(-1));
  await lastIcon.scrollIntoViewIfNeeded();
  await expect(lastIcon).toBeInViewport();
  expect(await picker.evaluate(panel => Math.max(...Array.from(panel.querySelectorAll('.uni-scroll-view'), el => el.scrollTop)))).toBeGreaterThan(0);
  await lastIcon.click();
  await button(picker, '选择颜色 #722ed1').click();
  await button(picker, '自定义图标与颜色值').click();
  await expect(field(picker, '图标代码')).toHaveValue(iconNames.at(-1));
  await expect(field(picker, '颜色值')).toHaveValue('#722ed1');
  await field(picker, '颜色值').fill('#ABCDEF');
  await field(picker, '搜索图标').fill('lucide:book-open');
  await button(picker, '选择图标 lucide:book-open').click();
  await expect(field(picker, '图标代码')).toHaveValue('lucide:book-open');
  await field(picker, '图标代码').fill('custom:updated');
  await button(picker, '确定').click();
  await expect(picker).toHaveCount(0);
  expect(state.writes).toEqual([{ id }]);
  state.fail = true;
  await button(dialog, '保存').click();
  await expect(dialog.getByRole('alert')).toHaveText('模拟保存失败');
  expect(state.row).toEqual(original);
  await openAppearance(page, dialog);
  await expect(field(picker, '搜索图标')).toHaveValue('');
  await expect(field(picker, '颜色值')).toHaveCount(0);
  await button(picker, '自定义图标与颜色值').click();
  await expect(field(picker, '颜色值')).toHaveValue('#ABCDEF');
  await expect(field(picker, '图标代码')).toHaveValue('custom:updated');
  await button(picker, '取消').click();
  await expect(picker).toHaveCount(0);
  state.fail = false;
  await button(dialog, '保存').click();
  await expect(dialog).toHaveCount(0);
  const changes = { id, color: '#ABCDEF', icon: 'custom:updated' };
  expect(state.writes).toEqual([{ id }, changes, changes]);
  expect(state.row).toEqual({ ...original, ...changes });
  await button(page, '编辑分类：' + original.name).click();
  await expect(dialog.locator('textarea')).toHaveCount(0);
  await openAppearance(page, dialog);
  await expect(field(picker, '图标代码')).toHaveCount(0);
  await expect(field(picker, '颜色值')).toHaveCount(0);
  await expect(field(picker, '搜索图标')).toHaveValue('');
  await button(picker, '全部图标').click();
  await expect(picker.getByRole('button', { name: /^选择图标 / })).toHaveCount(iconNames.length);
});

test('管理员仍能编辑公共时迹分类的描述、图标和颜色', async ({ page, apiMock }) => {
  const state = await start(page, apiMock, true);
  const dialog = editor(page);
  await expect(dialog.getByText(original.name, { exact: true })).toBeVisible();
  await expect(button(dialog, '分类描述')).toHaveAttribute('aria-expanded', 'false');
  await button(dialog, '分类描述').click();
  await button(dialog, '自定义颜色').click();
  await button(dialog, '自定义图标').click();
  await expect(field(dialog, '自定义颜色值')).toHaveValue(original.color);
  await expect(field(dialog, '图标名称')).toHaveValue(original.icon);
  await expect(field(dialog, '描述')).toHaveValue(original.description);
  await button(dialog, '选择分类图标').click();
  const icons = page.getByRole('dialog', { name: '选择分类图标', exact: true });
  await expect(icons.getByRole('button', { name: /^选择图标 / })).toHaveCount(iconNames.length);
  await button(icons, '关闭').click();
  await expect(field(dialog, '图标名称')).toHaveValue(original.icon);
  await field(dialog, '描述').fill('更新后仍应保留的说明');
  await button(dialog, '保存').click();
  await expect(dialog).toHaveCount(0);
  expect(state.writes).toEqual([{ description: '更新后仍应保留的说明' }]);
});

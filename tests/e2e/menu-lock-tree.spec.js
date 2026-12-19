const { test, expect } = require('./support/test');

const noteId = '9223372036854775807';
async function setup(page, hasPassword = true) {
  const state = { locked: [noteId], writes: [], fail: false };
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'menu-tree-fixture'));
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    let data = [];
    if (path === '/api/user/info') data = { id: 'fixture', nickname: '模拟用户' };
    if (path === '/api/menu/all') data = [
      { name: '记录', meta: { menuId: 'root', title: '记录' }, children: [
        { name: '笔记', meta: { menuId: noteId, title: '笔记' } },
        { name: '资料', meta: { menuId: 'folder', title: '资料' }, children: [
          { name: '归档', meta: { menuId: 'archive', title: '工作与生活资料归档的长菜单名称' } },
        ] },
      ] },
      { name: '财务', meta: { menuId: 'finance', title: '财务' }, children: [
        { name: '收入', meta: { menuId: 'income', title: '收入' } },
        { name: '支出', meta: { menuId: 'expense', title: '支出' } },
      ] },
      { name: '配置分组', children: [{ name: '配置', meta: { menuId: 'settings', title: '配置' } }] },
      { name: '关于', meta: { menuId: 'about', title: '关于' } },
    ];
    if (path === '/api/auth/secondary-password/status') data = { hasPassword };
    if (path === '/api/auth/secondary-lock/unlocks') data = {};
    if (path === '/api/auth/secondary-lock/menus') {
      if (route.request().method() === 'PUT') {
        state.writes.push(route.request().postDataJSON());
        if (state.fail) return route.fulfill({ json: { code: 1, message: '模拟保存失败' } });
        state.locked = state.writes.at(-1).menuIds;
      }
      data = state.locked;
    }
    await route.fulfill({ json: { code: 0, data } });
  });
  await page.goto('/#/pages/profile-settings/security');
  await expect(page.getByRole('button', { name: '展开记录', exact: true })).toBeVisible();
  return state;
}

test('默认收起、父子联动与半选反馈，失败重试和长 ID 保存', async ({ page }) => {
  const state = await setup(page);
  const note = page.locator('[aria-label="锁定记录 / 笔记"]');
  const root = page.getByRole('checkbox', { name: '锁定记录', exact: true });
  const finance = page.getByRole('checkbox', { name: '锁定财务', exact: true });
  await expect(note).toHaveCount(0);
  await expect(root).toHaveAttribute('aria-checked', 'mixed');
  await expect(finance).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('button', { name: '展开记录', exact: true }).click();
  await expect(note).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: '展开记录 / 资料', exact: true })).toBeVisible();
  await root.click();
  await expect(root).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: '展开记录 / 资料', exact: true }).click();
  const archive = page.getByRole('checkbox', { name: '锁定记录 / 资料 / 工作与生活资料归档的长菜单名称', exact: true });
  await expect(archive).toHaveAttribute('aria-checked', 'true');
  await archive.click();
  await expect(root).toHaveAttribute('aria-checked', 'mixed');
  await expect(page.getByRole('checkbox', { name: '锁定记录 / 资料', exact: true })).toHaveAttribute('aria-checked', 'false');
  await expect(note).toHaveAttribute('aria-checked', 'true');
  await note.click();
  await expect(root).toHaveAttribute('aria-checked', 'false');
  await archive.click();
  await expect(root).toHaveAttribute('aria-checked', 'mixed');
  await expect(page.getByRole('checkbox', { name: '锁定记录 / 资料', exact: true })).toHaveAttribute('aria-checked', 'true');
  await archive.click();
  await note.click();
  await page.getByRole('button', { name: '收起记录', exact: true }).click();
  await expect(root).toHaveAttribute('aria-checked', 'mixed');
  await expect(note).toHaveCount(0);
  await page.getByRole('button', { name: '展开财务', exact: true }).click();
  const income = page.getByRole('checkbox', { name: '锁定财务 / 收入', exact: true });
  const expense = page.getByRole('checkbox', { name: '锁定财务 / 支出', exact: true });
  await income.click();
  await expect(finance).toHaveAttribute('aria-checked', 'mixed');
  await expense.click();
  await expect(finance).toHaveAttribute('aria-checked', 'true');
  await finance.click();
  await expect(income).toHaveAttribute('aria-checked', 'false');
  await expect(expense).toHaveAttribute('aria-checked', 'false');
  await income.click();
  await page.getByRole('button', { name: '收起财务', exact: true }).click();
  await expect(finance).toHaveAttribute('aria-checked', 'mixed');
  state.fail = true;
  await page.getByRole('button', { name: '保存菜单锁', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '确认菜单锁', exact: true });
  await dialog.locator('[aria-label="二级密码"] input').fill('001234');
  await dialog.getByRole('button', { name: '确认密码', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('模拟保存失败');
  state.fail = false;
  await dialog.getByRole('button', { name: '确认密码', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(state.writes.at(-1)).toEqual({ menuIds: [noteId, 'income'], secondaryPassword: '001234' });
  await expect(page.getByRole('button', { name: '展开财务', exact: true })).toBeVisible();
});

test('未设置二级密码时可以展开目录但不可修改菜单锁', async ({ page }) => {
  await setup(page, false);
  await expect(page.locator('[aria-label="锁定记录"]')).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByRole('button', { name: '保存菜单锁', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: '展开记录', exact: true }).click();
  await expect(page.getByRole('button', { name: '收起记录', exact: true })).toBeVisible();
});

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`菜单锁树形布局 ${width} ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ colorScheme: theme });
    await setup(page);
    await page.screenshot({ path: `artifacts/menu-lock-tree/${width}-${theme}-collapsed.png`, fullPage: true });
    await page.getByRole('button', { name: '展开记录', exact: true }).click();
    await page.getByRole('button', { name: '展开记录 / 资料', exact: true }).click();
    const parent = await page.getByText('记录', { exact: true }).boundingBox();
    const child = await page.getByText('笔记', { exact: true }).boundingBox();
    const nested = await page.getByText('工作与生活资料归档的长菜单名称', { exact: true }).boundingBox();
    expect(child.x).toBeGreaterThan(parent.x);
    expect(nested.x).toBeGreaterThan(child.x);
    const expand = await page.getByRole('button', { name: '收起记录', exact: true }).boundingBox();
    expect(expand.width).toBeGreaterThanOrEqual(44);
    expect(expand.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `artifacts/menu-lock-tree/${width}-${theme}.png`, fullPage: true });
  });
}

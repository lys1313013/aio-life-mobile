const { test, expect } = require('./support/test');
const path = require('node:path');
const fs = require('node:fs');
const { pullDown } = require('./gestures');
const { dismissModal } = require('./modal');
const { stableBox } = require('./support/geometry');
const { chooseCategory, swipeCategoryRow } = require('./support/category-field');
function gate() { let release; const promise = new Promise(resolve => { release = resolve; }); return { promise, release }; }

const categoryRows = [
  { id: '9223372036854775701', parentId: null, userId: '9223372036854775807', name: '模拟一级分类', color: '#3b82f6', icon: 'lucide:book-open', isTrackTime: 0, isEnabled: 1, sortOrder: 10 },
  { id: '9223372036854775702', parentId: null, userId: '9223372036854775807', name: '模拟分类与较长的名称，用于检查多行换行及右侧操作按钮对齐', color: '#10b981', icon: 'lucide:book-open', isTrackTime: 1, isEnabled: 1, sortOrder: 20 },
  { id: '9223372036854775703', parentId: '9223372036854775701', userId: '9223372036854775807', name: '模拟子分类', color: '#f59e0b', icon: 'lucide:book-open', isTrackTime: 0, isEnabled: 1, sortOrder: 30 },
];
async function openCategories(page, apiMock, admin = false, { rows = categoryRows, handlers = {}, waitForRows = true } = {}) {
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'category-fixture'));
  const ok = data => ({ json: { code: 0, message: null, data } });
  apiMock({
    'GET /api/user/info': ok({ id: '9223372036854775807', nickname: '分类模拟用户', roles: ['admin'] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/timeTrackerCategory/list': ok(rows),
    'GET /api/timeTrackerCategory/hidden': ok([]),
    'GET /api/timeTrackerCategory/admin/list': ok(rows),
    ...handlers,
  });
  await page.goto('/#/pages/categories/index' + (admin ? '?admin=1' : ''));
  await expect(page.locator('html')).not.toHaveClass(/aio-page-motion/);
  if (waitForRows) await expect(page.locator('.category-card')).toHaveCount(rows.length);
}

for (const admin of [false, true]) {
  test(`category search and secondary actions preserve access ${admin ? 'admin' : 'personal'}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openCategories(page, apiMock, admin);
    await expect(page.getByRole('switch')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '编辑分类', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '新增子分类', exact: true })).toHaveCount(0);
    const firstCard = page.locator('.category-card').filter({ hasText: '模拟一级分类' });
    const more = firstCard.getByRole('button', { name: '更多分类操作', exact: true });
    const menu = firstCard.getByRole('group', { name: '模拟一级分类的分类操作', exact: true });
    await more.click();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(menu.getByRole('button', { name: '隐藏分类', exact: true })).toBeVisible();
    await expect(menu.getByRole('button', { name: '删除分类', exact: true })).toBeVisible();
    await more.click();
    await expect(menu).toHaveCount(0);
    await more.click();
    await expect(menu.getByRole('button')).toHaveText(['新增子分类', '隐藏', '删除']);
    await menu.getByRole('button', { name: '删除分类', exact: true }).click();
    const confirmation = page.getByRole('dialog', { name: '删除分类', exact: true });
    await expect(confirmation).toContainText('删除「模拟一级分类」？已有记录或子分类时无法删除。');
    await confirmation.getByRole('button', { name: '取消', exact: true }).click();
    await expect(confirmation).toHaveCount(0);
    await menu.getByRole('button', { name: '新增子分类', exact: true }).click();
    const editor = page.getByRole('dialog', { name: '编辑分类', exact: true });
    await expect(editor.getByLabel('上级分类', { exact: true }).locator('.form-field-picker-value')).toHaveText('模拟一级分类');
    await expect(menu).toHaveCount(0);
    await dismissModal(page);
    await expect(editor).toHaveCount(0);
    await more.press('Enter');
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(more).toBeFocused();
    await more.press('Escape');
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await firstCard.getByRole('button', { name: '收起子分类', exact: true }).click();
    await expect(page.locator('.category-card')).toHaveCount(2);
    await more.click();
    await page.getByRole('button', { name: '展开搜索', exact: true }).click();
    await expect(menu).toHaveCount(0);
    await page.getByRole('searchbox', { name: '搜索分类', exact: true }).fill('模拟子分类');
    await expect(page.locator('.category-card')).toHaveCount(1);
    const match = page.getByRole('button', { name: '编辑分类：模拟子分类', exact: true });
    await expect(match.getByText('模拟一级分类', { exact: true })).toBeVisible();
    await page.getByRole('searchbox', { name: '搜索分类', exact: true }).fill('没有这个分类的模拟搜索');
    await expect(page.getByText('未找到匹配分类', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '清空搜索', exact: true }).click();
    await expect(page.locator('.category-card')).toHaveCount(2);
    await page.getByRole('button', { name: '展开搜索', exact: true }).click();
    await expect(page.getByRole('searchbox', { name: '搜索分类', exact: true })).toHaveValue('');
    await firstCard.getByRole('button', { name: '编辑分类：模拟一级分类', exact: true }).click();
    await expect(editor.getByRole('switch', { name: '显示时长统计卡', exact: true })).toBeVisible();
  });

  test(`时迹分类三点菜单切换行后只删除当前项，失败可重试 ${admin ? '公共' : '个人'}`, async ({ page, apiMock }) => {
    const [first, second] = categoryRows;
    const rows = [first, second].map(row => ({ ...row, preset: admin }));
    const path = '/api/timeTrackerCategory/' + (admin ? 'admin/' : '') + second.id;
    const writes = [];
    await openCategories(page, apiMock, admin, { rows, handlers: {
      ['DELETE ' + path]: request => {
        writes.push(new URL(request.url()).pathname);
        return { json: writes.length === 1
          ? { code: 1, message: '模拟删除失败', data: null }
          : { code: 0, message: null, data: null } };
      },
    } });
    const card = row => page.locator('.category-card').filter({ hasText: row.name });
    const more = row => card(row).getByRole('button', { name: '更多分类操作' });
    const remove = row => card(row).getByRole('button', { name: '删除分类', exact: true });
    const confirm = page.getByRole('dialog', { name: '删除分类', exact: true });
    await more(first).click();
    await remove(first).click();
    await expect(confirm).toContainText(first.name);
    await confirm.getByRole('button', { name: '取消' }).click();
    await more(first).click();
    await more(second).click();
    await remove(second).click();
    await expect(confirm).toContainText(second.name);
    expect(writes).toEqual([]);
    await confirm.getByRole('button', { name: '确定' }).click();
    await expect(confirm).toContainText('模拟删除失败');
    await confirm.getByRole('button', { name: '确定' }).click();
    await expect(confirm).toHaveCount(0);
    await expect(card(second)).toHaveCount(0);
    await more(first).click();
    await expect(remove(first)).toBeEnabled();
    expect(writes).toEqual([path, path]);
  });
}

test('时迹左滑只删除个人叶子项，菜单互斥且保留原来的父级', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const [root, , child] = categoryRows;
  const preset = { ...categoryRows[1], preset: true, name: '预设时迹' };
  const writes = [];
  await openCategories(page, apiMock, false, {
    rows: [root, child, preset],
    handlers: {
      ['DELETE /api/timeTrackerCategory/' + child.id]: request => { writes.push(request.method()); return { json: { code: 0, message: null, data: null } }; },
    },
  });
  const card = row => page.locator('.category-card').filter({ hasText: row.name });
  const action = page.getByRole('button', { name: '删除分类：' + child.name, exact: true });
  for (const row of [root, preset]) {
    await swipeCategoryRow(card(row));
    await expect(page.getByRole('button', { name: /^删除分类：/ })).toHaveCount(0);
  }
  await swipeCategoryRow(card(child));
  await expect(action).toBeEnabled();
  await card(root).getByRole('button', { name: '更多分类操作' }).click();
  await expect(action).toHaveCount(0);
  await expect(card(root).getByRole('group')).toBeVisible();
  await card(root).getByRole('button', { name: '更多分类操作' }).click();
  await swipeCategoryRow(card(child));
  await action.click();
  const confirm = page.getByRole('dialog', { name: '删除' + child.name, exact: true });
  await expect(confirm).toContainText('删除「模拟子分类」');
  expect(writes).toEqual([]);
  await confirm.getByRole('button', { name: '确定', exact: true }).click();
  await expect(card(child)).toHaveCount(0);
  await expect(card(root)).toBeVisible();
  await expect(card(preset)).toBeVisible();
  expect(writes).toEqual(['DELETE']);
});

test('个人时迹父分类按 ID 选择，取消搜索保留草稿，恢复公共父级不提交占位值', async ({ page, apiMock }) => {
  const writes = [];
  const preset = { ...categoryRows[2], preset: true, templateId: '9223372036854775654', inheritParent: false };
  // 9 个父分类加上“无”和“跟随公共分类”，覆盖可搜索的长列表。
  const data = [categoryRows[0], categoryRows[1], preset, ...Array.from({ length: 7 }, (_, i) => ({
    ...categoryRows[0], id: String(100 + i), name: '其他一级分类' + (i + 1), sortOrder: 40 + i,
  }))];
  await openCategories(page, apiMock, false, { rows: data, handlers: {
    'PUT /api/timeTrackerCategory': request => {
      writes.push(request.postDataJSON());
      return { json: { code: 0, message: null, data: null } };
    },
  } });
  const edit = page.getByRole('button', { name: '编辑分类：模拟子分类', exact: true });
  const field = page.getByRole('button', { name: '上级分类', exact: true });
  const save = page.getByRole('button', { name: '保存', exact: true });
  await edit.click();
  const name = page.getByRole('textbox', { name: '分类名称', exact: true });
  await name.fill('模拟草稿');
  await field.click();
  const choices = page.getByRole('dialog', { name: '选择上级分类', exact: true });
  await expect(choices.getByRole('button', { name: preset.name })).toHaveCount(0);
  await choices.getByRole('textbox', { name: '搜索上级分类' }).fill('不存在');
  await expect(choices.getByText('未找到匹配的上级分类')).toBeVisible();
  await choices.getByRole('button', { name: '关闭' }).click();
  await expect(name).toHaveValue('模拟草稿');
  await expect(field).toHaveText(data[0].name);
  await chooseCategory(page, '上级分类', data[1].name);
  await save.click();
  await expect(field).toHaveCount(0);
  expect(writes[0]).toMatchObject({ id: preset.templateId, parentId: data[1].id, inheritParent: false, name: '模拟草稿' });
  await edit.click();
  await chooseCategory(page, '上级分类', '跟随公共分类');
  await save.click();
  await expect(field).toHaveCount(0);
  expect(writes[1]).toMatchObject({ id: preset.templateId, parentId: null, inheritParent: true });
});

test('个人时迹新增由服务端按最终选择的父级分配顺序', async ({ page, apiMock }) => {
  const writes = [];
  await openCategories(page, apiMock, false, { handlers: {
    'POST /api/timeTrackerCategory': request => {
      writes.push(request.postDataJSON());
      return { json: { code: 0, message: null, data: null } };
    },
  } });
  await page.getByRole('button', { name: '新增', exact: true }).click();
  const editor = page.getByRole('dialog', { name: '编辑分类', exact: true });
  await editor.getByRole('textbox', { name: '分类名称', exact: true }).fill('通勤');
  await chooseCategory(page, '上级分类', categoryRows[0].name);
  await expect(editor.getByText('排序', { exact: true })).toHaveCount(0);
  await editor.getByRole('button', { name: '保存', exact: true }).click();
  await expect(editor).toHaveCount(0);
  expect(writes).toEqual([expect.objectContaining({ name: '通勤', parentId: categoryRows[0].id })]);
  expect(writes[0]).not.toHaveProperty('sortOrder');
  expect(writes[0]).not.toHaveProperty('description');
});

test('admin moves public siblings with a single request and keeps the saved order in the editor', async ({ page, apiMock }) => {
  const [first, second] = categoryRows;
  const moves = [];
  await openCategories(page, apiMock, true, { handlers: {
    'PUT /api/timeTrackerCategory/admin/order': (request) => {
      moves.push(request.postDataJSON());
      return { json: { code: 0, message: null, data: [
        { id: second.id, sortOrder: 0 }, { id: first.id, sortOrder: 10 },
      ] } };
    },
  } });
  await page.getByRole('button', { name: '编辑分类：' + second.name, exact: true }).click();
  const editor = page.getByRole('dialog', { name: '编辑分类', exact: true });
  await editor.getByRole('button', { name: '上移分类', exact: true }).click();
  await expect(editor.locator('input[aria-label="排序"]')).toHaveValue('0');
  expect(moves).toEqual([{ id: second.id, targetId: first.id, after: false }]);
  await dismissModal(page);
  await expect(page.locator('.category-card').first()).toContainText(second.name);
});

test('时迹分类隐藏即时生效，跨行保存可并发，失败只恢复对应行', async ({ page, apiMock }) => {
  const [first, second, child] = categoryRows;
  const failed = gate(), saved = gate(), writes = [];
  let reads = 0;
  try {
    await openCategories(page, apiMock, false, { handlers: {
      'GET /api/timeTrackerCategory/list': () => {
        reads++;
        return { json: { code: 0, message: null, data: categoryRows } };
      },
      'PUT /api/timeTrackerCategory': async request => {
        const payload = request.postDataJSON();
        writes.push(payload);
        if (payload.id === first.id) {
          await failed.promise;
          return { json: { code: 1, message: '模拟隐藏失败', data: null } };
        }
        await saved.promise;
        return { json: { code: 0, message: null, data: true } };
      },
    } });
    const card = item => page.locator('.category-card').filter({ has: page.getByRole('button', { name: '编辑分类：' + item.name, exact: true }) });
    const menu = item => card(item).getByRole('group', { name: item.name + '的分类操作', exact: true });
    const showMore = item => card(item).getByRole('button', { name: '更多分类操作', exact: true }).click();
    await showMore(first);
    await menu(first).getByRole('button', { name: '隐藏分类', exact: true }).click();
    await expect(card(first)).toContainText('已隐藏');
    await expect(card(child)).toHaveCount(0);
    const restore = menu(first).getByRole('button', { name: '恢复分类', exact: true });
    await expect(restore).toBeDisabled();
    await restore.press('Enter');
    await expect(page.getByRole('button', { name: '编辑分类：' + second.name, exact: true })).toBeEnabled();
    const create = page.getByRole('button', { name: '新增', exact: true });
    await create.click();
    const editor = page.getByRole('dialog', { name: '编辑分类', exact: true });
    await expect(editor).toBeVisible();
    await editor.getByRole('button', { name: '取消', exact: true }).click();
    await expect(editor).toHaveCount(0);

    await showMore(second);
    await menu(second).getByRole('button', { name: '隐藏分类', exact: true }).click();
    await expect(card(second)).toContainText('已隐藏');
    await expect.poll(() => writes).toEqual([{ id: first.id, isEnabled: 0 }, { id: second.id, isEnabled: 0 }]);
    const completed = page.waitForResponse(response => response.request().method() === 'PUT'
      && response.request().postDataJSON().id === second.id);
    saved.release();
    await completed;
    await expect(menu(second).getByRole('button', { name: '恢复分类', exact: true })).toBeEnabled();
    failed.release();
    await expect(page.getByText(first.name + '：模拟隐藏失败', { exact: true })).toBeVisible();
    await expect(card(first)).not.toContainText('已隐藏');
    await expect(card(child)).toBeVisible();
    await expect(card(second)).toContainText('已隐藏');
    expect(reads).toBe(1);
  } finally {
    failed.release();
    saved.release();
  }
});

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`category compact rows ${width} ${theme}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: theme });
    await openCategories(page, apiMock);
    const rows = page.locator('.category-card');
    const first = rows.filter({ hasText: '模拟一级分类' });
    const child = rows.filter({ hasText: '模拟子分类' });
    const edit = first.getByRole('button', { name: '编辑分类：模拟一级分类', exact: true });
    const more = first.getByRole('button', { name: '更多分类操作', exact: true });
    await expect(page.locator('.category-type')).toHaveCount(0);
    expect(await edit.evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
    expect(await rows.evaluateAll(elements => elements.every(element => element.scrollWidth <= element.clientWidth + 1))).toBe(true);
    const editBox = await edit.boundingBox();
    expect(editBox.width).toBeGreaterThanOrEqual(44);
    expect(editBox.height).toBeGreaterThanOrEqual(44);
    const output = path.resolve('artifacts/ui-fixes-2026-10-25/categories');
    fs.mkdirSync(output, { recursive: true });
    await page.screenshot({ path: path.join(output, `list-${width}-${theme}.png`), fullPage: true });
    const firstBox = await stableBox(first);
    const childBox = await stableBox(child);
    await more.click();
    const menu = first.getByRole('group', { name: '模拟一级分类的分类操作', exact: true });
    const actions = menu.getByRole('button');
    await expect(actions).toHaveText(['新增子分类', '隐藏', '删除']);
    await expect(menu).toBeInViewport({ ratio: 1 });
    const [addBox, hideBox, deleteBox] = await Promise.all((await actions.all()).map(action => action.boundingBox()));
    expect(hideBox.y).toBeGreaterThanOrEqual(addBox.y + addBox.height);
    expect(deleteBox.y).toBeGreaterThanOrEqual(hideBox.y + hideBox.height);
    expect(deleteBox.height).toBeGreaterThanOrEqual(44);
    await expect(menu.getByText('删除', { exact: true })).toHaveCSS('color', theme === 'dark' ? 'rgb(255, 112, 122)' : 'rgb(185, 28, 28)');
    const menuBox = await stableBox(menu);
    const moreBox = await more.boundingBox();
    expect(menuBox.x).toBeGreaterThanOrEqual(firstBox.x);
    expect(menuBox.x + menuBox.width).toBeCloseTo(moreBox.x + moreBox.width, 0);
    expect(menuBox.y).toBeGreaterThanOrEqual(moreBox.y + moreBox.height);
    expect(menuBox.y).toBeLessThan(childBox.y + childBox.height);
    expect((await stableBox(first)).height).toBeCloseTo(firstBox.height, 0);
    expect((await stableBox(child)).y).toBeCloseTo(childBox.y, 0);
    await page.screenshot({ path: path.join(output, `menu-${width}-${theme}.png`), fullPage: true });
    await more.click();
    await expect(menu).toHaveCount(0);
    await edit.click();
    const dialog = page.getByRole('dialog', { name: '编辑分类', exact: true });
    await expect(dialog.getByRole('button', { name: '保存', exact: true })).toBeVisible();
    await expect(dialog.getByText('时间类型', { exact: true })).toHaveCount(0);
    await page.screenshot({ path: path.join(output, `editor-${width}-${theme}.png`), fullPage: true });
  });

  test(`category loading and refresh retain compact rows ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: theme });
    const state = { pending: gate(), fail: false, rows: categoryRows };
    const response = async () => {
      await state.pending.promise;
      return { json: state.fail ? { code: 1, message: '模拟分类加载失败' } : { code: 0, message: null, data: state.rows } };
    };
    try {
      await openCategories(page, apiMock, false, {
        waitForRows: false, handlers: { 'GET /api/timeTrackerCategory/list': response },
      });
      const pageState = page.locator('.page-state').first();
      await expect(page.getByRole('status', { name: '正在加载分类', exact: true })).toBeVisible();
      const skeletonHeight = (await page.locator('.category-card-skeleton').first().boundingBox()).height;
      await page.screenshot({ path: info.outputPath('loading.png') });
      state.pending.release();
      const rows = page.locator('.category-card');
      await expect(rows).toHaveCount(3);
      const height = (await rows.first().boundingBox()).height;
      expect(Math.abs(height - skeletonHeight)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: info.outputPath('content.png') });

      state.pending = gate(); state.fail = true;
      await pullDown(page, '.mobile-page-scroll');
      await expect(pageState).toHaveAttribute('aria-busy', 'true');
      await expect(rows).toHaveCount(3);
      await expect(page.locator('.category-card-skeleton')).toHaveCount(0);
      expect((await rows.first().boundingBox()).height).toBe(height);
      await page.screenshot({ path: info.outputPath('refreshing.png') });
      state.pending.release();
      await expect(page.getByRole('alert', { name: '更新失败：模拟分类加载失败', exact: true })).toBeVisible();
      await expect(rows).toHaveCount(3);
      await page.screenshot({ path: info.outputPath('refresh-failed.png') });

      state.fail = false; state.pending = gate();
      await page.getByRole('button', { name: '重试', exact: true }).click();
      await expect(pageState).toHaveAttribute('aria-busy', 'true');
      await expect(rows).toHaveCount(3);
      state.pending.release();
      await expect(pageState).toHaveAttribute('aria-busy', 'false');
      await expect(page.getByRole('alert')).toHaveCount(0);
      expect((await rows.first().boundingBox()).height).toBe(height);

      state.rows = [];
      await pullDown(page, '.mobile-page-scroll');
      await expect(page.getByText('暂无分类', { exact: true })).toBeVisible();
      await expect(rows).toHaveCount(0);
      await page.screenshot({ path: info.outputPath('empty.png') });

      state.rows = [categoryRows[1]];
      await pullDown(page, '.mobile-page-scroll');
      await expect(rows).toHaveCount(1);
      await expect(rows.first()).toContainText(categoryRows[1].name);
      expect(await rows.first().evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
      await page.screenshot({ path: info.outputPath('single-long-name.png') });
    } finally { state.pending.release(); }
  });
}

test('分类菜单靠近屏幕底部时仍在三点下方完整显示', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 360 });
  await openCategories(page, apiMock);
  const card = page.locator('.category-card').filter({ hasText: categoryRows[1].name });
  const more = card.getByRole('button', { name: '更多分类操作', exact: true });
  await more.click();
  const menu = card.getByRole('group');
  await expect(menu).toBeInViewport({ ratio: 1 });
  const menuBox = await stableBox(menu);
  const moreBox = await more.boundingBox();
  expect(menuBox.y).toBeGreaterThanOrEqual(moreBox.y + moreBox.height);
  await menu.getByRole('button', { name: '删除分类', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: '删除分类', exact: true });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: '取消', exact: true }).click();
  await expect(confirm).toHaveCount(0);
});

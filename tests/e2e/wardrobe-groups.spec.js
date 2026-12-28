const { expectAnnouncementOnly } = require('./support/loading');
const { test, expect } = require('./support/test');
const { swipeCategoryRow } = require('./support/category-field');
const { waitForMotion } = require('./support/motion');
const { pullDown } = require('./gestures');

const child = '秋冬户外长距离跑步训练服和防风防雨保暖装备';
const tree = [
  ['上衣', 'shirt', 'T恤', '衬衫', '卫衣'], ['下装', 'pants', '牛仔裤', '休闲裤', '裙子'],
  ['鞋子', 'shoe', '运动鞋', '皮鞋', '拖鞋'], ['配饰', 'accessory', '帽子', '围巾', '手表'],
  ['外套', 'jacket', '夹克', '大衣', '羽绒服'], ['套装', null, '连衣裙'], ['家居服', null, '睡衣'],
].map(([name, icon, ...names], i) => ({
  id: String(i + 1), name, icon, preset: true, parentId: null, sortOrder: i * 10,
  children: names.map((label, j) => ({
    id: String(100 + i * 10 + j), name: label, parentId: String(i + 1), preset: true, sortOrder: j * 10,
    icon: name === '上衣' ? 'shirt' : null,
  })),
}));
tree[2].children.push({ id: '9223372036854775806', name: child, parentId: '3', preset: false, sortOrder: 95 });
tree.push({ id: '8', name: '周末通勤', icon: 'mdi:tshirt-crew', preset: false, sortOrder: 70, children: [] });

const ok = data => ({ json: { code: 0, message: null, data } });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const route = '/#/pages/goods/wardrobe-categories';
async function setup(page, apiMock, handlers) {
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: ['user'] }),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/message/unread-count': ok({ count: 0 }),
    'GET /api/menu/all': ok([
      { id: '2201', path: '/profile/category-management', children: [
        { id: '1508', path: '/my-hub/exercise/category-config', meta: { icon: 'lucide:settings-2' } },
        { id: '1303', path: '/time/my-categories', meta: { icon: 'mdi:tag-multiple-outline' } },
      ] },
      { id: '1700', path: '/goods', children: [{ id: '1702', path: '/wardrobe', meta: { icon: 'ant-design:book-outlined' } }] },
    ]),
    ...handlers,
  });
}
for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`衣橱分类原地展开、预设保护与刷新 ${width} ${theme}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    let rows = tree, release, fail = false, reads = 0;
    const hold = () => new Promise(resolve => { release = resolve; });
    let pending = hold();
    await setup(page, apiMock, {
      'GET /api/wardrobe/categories': async () => {
        reads++;
        await pending;
        return fail ? { json: { code: 1, message: '分类加载失败', data: null } } : ok(rows);
      },
    });
    const shot = async kind => {
      await waitForMotion(page);
      await page.screenshot({ path: `artifacts/wardrobe-groups/${width}-${theme}-${kind}.png` });
    };
    const grid = page.locator('.category-grid');
    const height = async () => (await page.locator('.categories-page .page-state').boundingBox()).height;
    const cards = grid.getByRole('group');
    try {
      await page.goto('/#/pages/profile/index');
      await button(page, '分类管理').click();
      const entries = page.locator('.directory-row[role="button"]');
      await expect(entries).toHaveText(['时迹分类', '运动分类', '支出分类', '收入分类', '支付方式', '设备分类', '生活用品分类', '衣橱分类']);
      await shot('directory');
      await button(page, '衣橱分类').click();
      await expect(page).toHaveURL(route);
      await expect(button(page, '新增衣橱分类')).toHaveCount(0);
      await expect(page.getByText('总价值')).toHaveCount(0);
      await expect(page.getByRole('status', { name: '正在加载衣橱分类' })).toBeVisible();
      const initial = await height();
      release();
      await expect(cards).toHaveCount(tree.length);
      await shot('list');
      expect(Math.abs(await height() - initial)).toBeLessThan(initial * 0.3);
      const first = grid.getByRole('group', { name: '上衣' });
      const heading = first.locator('.category-head .garment img');
      await expect.poll(() => heading.evaluate(node => node.naturalWidth)).toBeGreaterThan(0);
      const topImage = await heading.getAttribute('src');
      await expect(grid.getByRole('group', { name: '周末通勤' }).locator('.garment')).toHaveCount(0);
      await expect(first.locator('.category-child')).toHaveText(['T恤', '衬衫', '卫衣']);
      await expect(first.getByRole('button', { name: /^(编辑|删除)分类/ })).toHaveCount(0);
      await expect(button(first, '查看分类上衣')).toBeVisible();
      await expect(button(first, '查看分类衬衫')).toBeVisible();
      const firstBox = await first.boundingBox();
      const secondBox = await grid.getByRole('group', { name: '下装' }).boundingBox();
      expect(firstBox.y === secondBox.y).toBe(width >= 700);
      await expect(button(page, '编辑分类周末通勤')).toBeVisible();
      const detail = page.getByRole('dialog', { name: '衣橱分类详情' });
      await button(first, '查看分类衬衫').click();
      await expect(detail).toContainText('上衣');
      await expect(detail).toContainText('衬衫');
      await expect(detail).toContainText('系统预设');
      await expect(detail.locator('.parent-preview img')).toHaveAttribute('src', topImage);
      const shirtImage = await detail.locator('.garment img').getAttribute('src');
      await expect(detail.getByText('排序', { exact: true })).toHaveCount(0);
      await expect(button(detail, '保存')).toHaveCount(0);
      await shot('detail');
      await button(detail, '关闭').click();
      const toggle = button(first, '查看分类上衣');
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect(page).toHaveURL(route);
      await expect(first.locator('.child-name')).toHaveText(['T恤', '衬衫', '卫衣']);
      const childRows = first.locator('.subcategory-row');
      const garments = childRows.locator('.garment img');
      await expect(garments).toHaveCount(3);
      await expect.poll(() => garments.evaluateAll(images =>
        new Set(images.filter(image => image.naturalWidth > 0).map(image => image.src)).size
      )).toBe(3);
      await expect(childRows.filter({ hasText: '衬衫' }).locator('.garment img')).toHaveAttribute('src', shirtImage);
      await expect(first.locator('.category-child')).toHaveCount(0);
      const bottom = grid.getByRole('group', { name: '下装' });
      const expandedBox = await first.boundingBox();
      expect(expandedBox.y).toBeCloseTo(firstBox.y, 0);
      expect(expandedBox.height).toBeGreaterThan(firstBox.height);
      const lowerBox = await bottom.boundingBox();
      if (width >= 700) expect(lowerBox).toEqual(secondBox);
      else expect(lowerBox.y).toBeGreaterThan(expandedBox.y + expandedBox.height);
      await expect(button(page, '筛选')).toHaveCount(0);
      await shot('children');
      await button(page, '查看分类衬衫').click();
      await expect(detail).toContainText('衬衫');
      await button(detail, '关闭').click();
      await button(first, '为上衣新增子分类').click();
      const dialog = page.getByRole('dialog', { name: '衣橱分类编辑' });
      await expect(button(dialog, '选择父分类')).toHaveText('上衣');
      await expect(dialog.getByText(/^(新增|编辑|衣橱分类)$/)).toHaveCount(0);
      await expect(button(dialog, '选择父分类').locator('.parent-preview img')).toHaveAttribute('src', topImage);
      await button(dialog, '取消').click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await button(bottom, '查看分类下装').click();
      await expect(first.locator('.child-name')).toHaveCount(3);
      await expect(bottom.locator('.child-name')).toHaveText(['牛仔裤', '休闲裤', '裙子']);
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(first.locator('.child-name')).toHaveCount(0);
      await expect(first.locator('.category-child')).toHaveText(['T恤', '衬衫', '卫衣']);
      await button(bottom, '查看分类下装').click();
      await expect(first).toBeInViewport();
      await expect(page).toHaveURL(route);
      expect(reads).toBe(1);
      const shoes = grid.getByRole('group', { name: '鞋子' });
      await shoes.locator('.category-head .category-art').click();
      await expect(button(shoes, '查看分类鞋子')).toHaveAttribute('aria-expanded', 'true');
      const edit = button(page, '编辑分类' + child);
      await expect(edit).toBeVisible();
      expect((await edit.boundingBox()).height).toBeGreaterThanOrEqual(44);
      const text = await page.getByText(child, { exact: true }).boundingBox();
      expect(text.x + text.width).toBeLessThanOrEqual((await edit.boundingBox()).x);
      await edit.click();
      await expect(dialog.getByRole('textbox', { name: '名称' })).toHaveValue(child);
      await expect(dialog.getByText(/^(新增|编辑|衣橱分类)$/)).toHaveCount(0);
      await expect(button(dialog, '选择父分类')).toHaveText('鞋子');
      await shot('edit');
      await button(dialog, '选择图标').click();
      const icons = page.getByRole('dialog', { name: '选择图标' });
      await expect(icons).toBeVisible();
      await expect(icons.getByRole('button', { name: /^选择图标/ })).toHaveCount(35);
      await expect(button(icons, '选择图标皮鞋')).toBeVisible();
      await expect(button(icons, '选择图标双肩包')).toBeVisible();
      await shot('icons');
      await icons.getByRole('textbox', { name: '搜索图标' }).fill('鞋子');
      await button(icons, '选择图标运动鞋').click();
      await expect(button(dialog, '选择图标')).toHaveText('运动鞋');
      await button(dialog, '选择父分类').click();
      const parents = page.getByRole('dialog', { name: '选择父分类' });
      await expect(button(parents, '上衣').locator('.parent-preview img')).toHaveAttribute('src', topImage);
      await expect(button(parents, '鞋子')).toHaveAttribute('aria-pressed', 'true');
      await expect(button(parents, '运动鞋')).toHaveCount(0);
      await shot('parents');
      await button(parents, '下装').click();
      await expect(button(dialog, '选择父分类')).toHaveText('下装');
      await expect(dialog.getByRole('textbox', { name: '名称' })).toHaveValue(child);
      await shot('selected');
      await button(dialog, '取消').click();
      await waitForMotion(page);
      await swipeCategoryRow(button(shoes, '查看分类' + child));
      await button(shoes, '删除分类：' + child).click();
      const confirm = page.getByRole('dialog', { name: '删除分类' + child });
      await expect(confirm).toContainText(child);
      await shot('confirm');
      await button(confirm, '取消').click();
      await waitForMotion(page);
      await button(shoes, '查看分类鞋子').click();
      await expect(button(shoes, '查看分类鞋子')).toHaveAttribute('aria-expanded', 'false');
      await expect(page).toHaveURL(route);
      await waitForMotion(page);
      for (const next of [tree.slice(0, 1), [], tree]) {
        const before = await height();
        rows = next;
        pending = hold();
        fail = !rows.length;
        await pullDown(page, '.mobile-page-scroll');
        const updating = page.getByRole('status', { name: '正在更新内容' });
        await expectAnnouncementOnly(updating);
        expect(await height()).toBeCloseTo(before, 0);
        release();
        if (fail) {
          const alert = page.getByRole('alert', { name: /分类加载失败/ });
          await expect(alert).toBeVisible();
          expect(await height()).toBeCloseTo(before, 0);
          fail = false;
          await button(alert, '重试').click();
        }
        await expect(updating).toHaveCount(0);
        await expect(cards).toHaveCount(next.length);
        if (!rows.length) await expect(page.getByText('暂无分类')).toBeVisible();
        await waitForMotion(page);
      }
      await button(page, '新增衣橱分类').click();
      await expect(dialog.getByRole('textbox', { name: '名称' })).toHaveValue('');
      await button(dialog, '取消').click();
      await button(page, '查看分类周末通勤').click();
      await button(page, '为周末通勤新增子分类').click();
      await expect(button(dialog, '选择父分类')).toHaveText('周末通勤');
      await button(dialog, '取消').click();
      await expect(page).toHaveURL(route);
      await button(page, '返回').click();
      await expect(page).toHaveURL('/#/pages/categories/directory');
    } finally { release(); }
  });
}

test('衣橱新增分类保留草稿，选择、取消和清除后按图标编号和父分类 ID 提交', async ({ page, apiMock }) => {
  const parentId = '9223372036854775807';
  const writes = [];
  await page.setViewportSize({ width: 360, height: 720 });
  await setup(page, apiMock, {
    'GET /api/wardrobe/categories': ok([...tree, { id: parentId, name: '训练服', preset: false, sortOrder: 80 }]),
    'POST /api/wardrobe/categories': request => {
      writes.push(request.postDataJSON());
      return { json: { code: 1, message: '模拟保存失败', data: null } };
    },
  });
  await page.goto(route);
  await expect(button(page, '编辑分类训练服')).toBeVisible();
  await button(page, '新增衣橱分类').click();
  const form = page.getByRole('dialog', { name: '衣橱分类编辑' });
  const icons = page.getByRole('dialog', { name: '选择图标' });
  const parents = page.getByRole('dialog', { name: '选择父分类' });
  await expect(form.getByText('图标', { exact: true })).toBeVisible();
  await expect(form.getByText('排序', { exact: true })).toHaveCount(0);
  await expect(button(form, '选择图标')).toHaveText('无');
  await form.getByRole('textbox', { name: '名称' }).fill('越野跑');
  await expect(form.getByRole('spinbutton', { name: '排序' })).toHaveCount(0);
  await button(form, '选择图标').click();
  const search = icons.getByRole('textbox', { name: '搜索图标' });
  await search.fill('book');
  await expect(icons.getByText('没有匹配的图标')).toBeVisible();
  await search.fill('运动');
  await button(icons, '选择图标运动服').click();
  await button(form, '选择父分类').click();
  await parents.getByRole('textbox', { name: '搜索父分类' }).fill('训练');
  await button(parents, '训练服').click();
  await button(form, '选择图标').click();
  await expect(button(icons, '选择图标运动服')).toHaveAttribute('aria-pressed', 'true');
  await button(icons, '关闭').click();
  await button(form, '选择父分类').click();
  await button(parents, '关闭').click();
  await button(form, '保存').click();
  await expect(form.getByRole('alert')).toHaveText('模拟保存失败');
  expect(writes).toEqual([{ name: '越野跑', icon: 'lucide-lab:jacket-sports', sortOrder: 0, parentId }]);
  await button(form, '选择图标').click();
  await button(icons, '无').click();
  await expect(button(form, '选择图标')).toHaveText('无');
  await button(form, '选择父分类').click();
  await button(parents, '无').click();
  await expect(button(form, '选择父分类')).toHaveText('无');
  await button(form, '保存').click();
  await expect(form.getByRole('alert')).toHaveText('模拟保存失败');
  expect(writes[1]).toEqual({ name: '越野跑', icon: '', sortOrder: 90, parentId: null });
});

test('子分类新增、改名、收起和移到一级后保留正确层级，删除失败可重试', async ({ page, apiMock }) => {
  const id = '9223372036854775807';
  const data = structuredClone(tree);
  const tops = data[0];
  let reads = 0, deletes = 0;
  const writes = [];
  await setup(page, apiMock, {
    'GET /api/wardrobe/categories': () => { reads++; return ok(data); },
    'POST /api/wardrobe/categories': request => {
      const body = request.postDataJSON();
      writes.push(body);
      tops.children.push({ ...body, id, preset: false, children: [] });
      return ok(null);
    },
    ['PUT /api/wardrobe/categories/' + id]: request => {
      const body = request.postDataJSON();
      writes.push(body);
      const row = tops.children.find(row => row.id === id);
      Object.assign(row, body);
      if (body.parentId === null) {
        tops.children = tops.children.filter(row => row.id !== id);
        data.push(row);
      }
      return ok(null);
    },
    ['DELETE /api/wardrobe/categories/' + id]: () => {
      if (++deletes === 1) return { json: { code: 1, message: '该分类仍有关联衣物，请先转移衣物', data: null } };
      data.splice(data.findIndex(row => row.id === id), 1);
      return ok(null);
    },
  });
  await page.goto(route);
  await button(page, '查看分类上衣').click();
  await button(page, '为上衣新增子分类').click();
  const dialog = page.getByRole('dialog', { name: '衣橱分类编辑' });
  const name = dialog.getByRole('textbox', { name: '名称' });
  await expect(button(dialog, '选择父分类')).toHaveText('上衣');
  await name.fill('  纯棉短袖  ');
  await button(dialog, '保存').click();
  await expect(button(page, '查看分类纯棉短袖')).toBeVisible();
  expect(writes[0]).toEqual({ name: '纯棉短袖', parentId: '1', sortOrder: 30, icon: '' });
  const before = reads;
  await button(page, '查看分类纯棉短袖').click();
  await expect(dialog.getByText('排序', { exact: true })).toHaveCount(0);
  await name.fill('通勤短袖');
  await button(dialog, '保存').click();
  await expect(button(page, '查看分类通勤短袖')).toBeVisible();
  expect(reads).toBe(before);
  expect(writes[1]).not.toHaveProperty('sortOrder');
  const topsCard = page.getByRole('group', { name: '上衣', exact: true });
  await expect(button(topsCard, '查看分类上衣')).toHaveAttribute('aria-expanded', 'true');
  await button(topsCard, '查看分类上衣').click();
  await expect(button(topsCard, '查看分类上衣')).toHaveAttribute('aria-expanded', 'false');
  await expect(page).toHaveURL(route);
  await expect(button(topsCard, '查看分类通勤短袖')).toBeVisible();
  await button(topsCard, '查看分类通勤短袖').click();
  await button(dialog, '选择父分类').click();
  await button(page.getByRole('dialog', { name: '选择父分类' }), '无').click();
  await button(dialog, '保存').click();
  await expect(button(page, '编辑分类通勤短袖')).toBeVisible();
  await expect(button(topsCard, '查看分类通勤短袖')).toHaveCount(0);
  expect(writes[2]).toMatchObject({ name: '通勤短袖', parentId: null, sortOrder: 80 });
  const beforeDelete = reads;
  await waitForMotion(page);
  await swipeCategoryRow(button(page, '查看分类通勤短袖'));
  await button(page, '删除分类：通勤短袖').click();
  const confirm = page.getByRole('dialog', { name: '删除分类通勤短袖' });
  await button(confirm, '确定').click();
  await expect(confirm.getByRole('alert')).toContainText('请先转移衣物');
  await expect(button(page, '编辑分类通勤短袖')).toBeVisible();
  await button(confirm, '确定').click();
  await expect(button(page, '查看分类通勤短袖')).toHaveCount(0);
  expect(deletes).toBe(2);
  expect(reads).toBe(beforeDelete);
});

test('初载失败不允许新增，重试后有子分类的一级分类不可降级或删除', async ({ page, apiMock }) => {
  let fail = true;
  const data = [{ id: '95', name: '日常', preset: false, children: [
    { id: '96', name: '通勤', preset: false, parentId: '95', children: [] },
  ] }];
  await setup(page, apiMock, {
    'GET /api/wardrobe/categories': () => fail ? { json: { code: 1, message: '模拟分类读取失败', data: null } } : ok(data),
  });
  await page.goto(route);
  await expect(page.getByRole('alert')).toContainText('模拟分类读取失败');
  await expect(button(page, '新增衣橱分类')).toHaveCount(0);
  fail = false;
  await button(page, '重试').click();
  await button(page, '编辑分类日常').click();
  const dialog = page.getByRole('dialog', { name: '衣橱分类编辑' });
  await expect(button(dialog, '选择父分类')).toHaveText('无');
  await expect(button(dialog, '选择父分类')).toBeDisabled();
  await expect(button(dialog, '删除')).toBeDisabled();
  await expect(dialog).toContainText('请先移动或删除子分类');
  await button(dialog, '取消').click();
  await waitForMotion(page);
  await swipeCategoryRow(button(page, '查看分类日常'));
  await expect(button(page, '删除分类：日常')).toHaveCount(0);
  await expect(button(page, '查看分类通勤')).toBeVisible();
});

test('刷新中原地展开同名子类并改名，慢响应不覆盖已保存的分类和展开状态', async ({ page, apiMock }) => {
  const data = ['上衣', '正装'].map((name, index) => ({
    id: String(index + 1), name, preset: true, children: [
      { id: String(index + 11), name: '衬衫', preset: false, parentId: String(index + 1), sortOrder: 1 },
    ],
  }));
  let release, reads = 0, saves = 0;
  const pending = new Promise(resolve => { release = resolve; });
  await page.setViewportSize({ width: 320, height: 640 });
  await setup(page, apiMock, {
    'GET /api/wardrobe/categories': async () => {
      const snapshot = structuredClone(data);
      if (++reads === 2) await pending;
      return ok(snapshot);
    },
    'PUT /api/wardrobe/categories/12': request => {
      saves++;
      Object.assign(data[1].children[0], request.postDataJSON());
      return ok(null);
    },
  });
  try {
    await page.goto(route);
    const tops = page.getByRole('group', { name: '上衣', exact: true });
    const suits = page.getByRole('group', { name: '正装', exact: true });
    await button(tops, '查看分类上衣').click();
    await expect(tops.locator('.child-name')).toHaveText('衬衫');
    await pullDown(page, '.mobile-page-scroll');
    const updating = page.getByRole('status', { name: '正在更新内容' });
    await expectAnnouncementOnly(updating);
    await button(suits, '查看分类正装').click();
    await button(suits, '编辑分类衬衫').click();
    const dialog = page.getByRole('dialog', { name: '衣橱分类编辑' });
    await expect(button(dialog, '选择父分类')).toHaveText('正装');
    await dialog.getByRole('textbox', { name: '名称' }).fill('礼服衬衫');
    await button(dialog, '保存').click();
    await expect(suits.locator('.child-name')).toHaveText('礼服衬衫');
    await expect(updating).toHaveCount(0);
    expect(saves).toBe(1);
    expect(reads).toBe(3);
    const stale = page.waitForResponse(response => response.url().endsWith('/api/wardrobe/categories'));
    release();
    await (await stale).finished();
    await waitForMotion(page);
    await expect(suits.locator('.child-name')).toHaveText('礼服衬衫');
    await expect(tops.locator('.child-name')).toHaveText('衬衫');
    await expect(page).toHaveURL(route);
    await swipeCategoryRow(button(suits, '查看分类礼服衬衫'));
    await expect(button(suits, '删除分类：礼服衬衫')).toBeInViewport();
    await page.setViewportSize({ width: 768, height: 900 });
    await expect(page.locator('.category-column')).toHaveCount(2);
    await expect(button(suits, '删除分类：礼服衬衫')).toHaveCount(0);
    await expect(suits.locator('.child-name')).toHaveText('礼服衬衫');
    await expect(tops.locator('.child-name')).toHaveText('衬衫');
    expect(reads).toBe(3);
  } finally {
    release();
  }
});

test('衣橱预设左滑没有删除，个人分类可在编辑框内确认删除', async ({ page, apiMock }) => {
  const personal = tree.find(row => !row.preset);
  const writes = [];
  await setup(page, apiMock, {
    'GET /api/wardrobe/categories': ok([tree[0], personal]),
    ['DELETE /api/wardrobe/categories/' + personal.id]: () => { writes.push(personal.id); return ok(null); },
  });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(route);
  const preset = button(page, '查看分类上衣');
  await expect(preset).toBeVisible();
  await waitForMotion(page);
  await swipeCategoryRow(preset);
  await expect(button(page, '删除分类：上衣')).toHaveCount(0);
  await expect(preset).toHaveAttribute('aria-expanded', 'false');
  await button(page, '编辑分类周末通勤').click();
  const editor = page.getByRole('dialog', { name: '衣橱分类编辑', exact: true });
  await button(editor, '删除').click();
  const confirm = editor.getByRole('dialog', { name: '删除', exact: true });
  await expect(confirm).toContainText('删除「周末通勤」？无法撤销。');
  expect(writes).toEqual([]);
  await button(confirm, '确定').click();
  await expect(editor).toHaveCount(0);
  await expect(button(page, '编辑分类周末通勤')).toHaveCount(0);
  await expect(preset).toBeVisible();
  expect(writes).toEqual([personal.id]);
});

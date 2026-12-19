const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');
const spacing = require('../../src/styles/spacing.json');

const childId = '9223372036854775806';
const groups = [
  ['上衣', 'T恤', '衬衫', '卫衣', '薄针织衫', '套头毛衣', '开衫'], ['下装', '牛仔裤', '休闲裤', '裙子'],
  ['鞋子', '运动鞋', '皮鞋', '拖鞋'], ['配饰', '帽子', '围巾', '手表'],
  ['外套', '夹克', '大衣', '羽绒服'], ['连身装', '连衣裙'], ['家居服', '睡衣'],
  ['运动服', '背心', '卫衣', '运动裤', '跑步短裤', '秋冬户外长距离跑步训练服'],
  ['内搭', '打底衫'], ['通勤', '衬衫'],
  ['包袋', '双肩包', '手提包'], ['首饰', '项链', '耳环'], ['特色服饰', '汉服', '旗袍'],
].map(([name, ...children], index) => ({
  id: String(index + 1), name, parentId: null, preset: name !== '通勤', icon: index === 0 ? 'shirt' : null,
  children: children.map((label, offset) => ({
    id: label === '羽绒服' ? childId : String(100 + index * 10 + offset),
    preset: name !== '通勤', icon: label === '套头毛衣' ? 'lucide-lab:sweater' : null,
    name: label, parentId: String(index + 1), children: [],
  })),
}));
const ok = data => ({ json: { code: 0, message: null, data } });

async function prepare(page, apiMock, categories, routes) {
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'wardrobe-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/wardrobe/categories': ok(categories),
    ...routes,
  });
}

async function openEditor(page, apiMock, categories, editing = false) {
  const writes = [];
  await prepare(page, apiMock, categories, {
    'GET /api/wardrobe/items/55': ok({ id: '55', name: '通勤衬衫', categoryId: '190', season: [] }),
    [editing ? 'PUT /api/wardrobe/items/55' : 'POST /api/wardrobe/items']: request => {
      writes.push(request.postDataJSON());
      return { json: { code: 1, message: '模拟保存失败' } };
    },
  });
  await page.goto('/#/pages/goods/wardrobe-edit' + (editing ? '?id=55' : ''));
  const trigger = page.getByRole('button', { name: '衣物分类', exact: true });
  const dialog = page.getByRole('dialog', { name: '选择衣物分类' });
  const option = name => dialog.getByRole('button', { name, exact: true });
  return { trigger, dialog, option, writes };
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`衣橱快捷筛选按分类 ID 确认，重置保留季节和关键词 ${width} ${theme}`, async ({ page, apiMock }) => {
    const height = width === 390 ? 844 : 960;
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme });
    const items = [
      { id: '51', name: '棉麻衬衫', categoryId: '101', categoryName: '衬衫', season: ['春'] },
      { id: '52', name: '通勤衬衫', categoryId: '190', categoryName: '衬衫', season: ['春'] },
      { id: '53', name: '短袖衬衫', categoryId: '190', categoryName: '衬衫', season: ['夏'] },
      { id: '54', name: '轻薄夹克', categoryId: '140', categoryName: '夹克', season: ['春'] },
    ];
    await prepare(page, apiMock, groups, {
      'GET /api/wardrobe/items': ok(items),
      'GET /api/wardrobe/stats': ok({ totalCount: items.length, totalValue: 0, avgPurchasePrice: 0,
        seasonCount: { 春: 3, 夏: 1 }, categoryCount: { 衬衫: 3, 夹克: 1 } }),
    });
    await page.goto('/#/pages/goods/wardrobe');
    const titles = page.locator('.item-title');
    await expect(titles).toHaveCount(items.length);
    await page.getByRole('button', { name: '筛选春季衣物' }).click();
    await page.getByRole('button', { name: '展开搜索' }).click();
    await page.getByRole('searchbox', { name: '搜索衣物' }).fill('衬衫');
    const trigger = page.getByRole('button', { name: '筛选', exact: true });
    const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
    const option = name => sheet.getByRole('button', { name, exact: true });
    const search = sheet.getByRole('textbox', { name: '搜索分类' });
    const shot = async state => {
      await waitForMotion(page);
      await page.screenshot({ path: `artifacts/wardrobe-filter/${width}-${theme}-${state}.png` });
    };
    await trigger.click();
    await expect(sheet.getByText('全部分类', { exact: true })).toBeVisible();
    await shot('open');
    expect((await option('上衣 / 套头毛衣').boundingBox()).height).toBe(spacing.controlMin);
    const panel = await sheet.boundingBox();
    expect(panel.width).toBeLessThanOrEqual(Math.min(width, 480));
    expect(panel.y + panel.height).toBeCloseTo(height, 0);
    await search.fill('衬衫');
    await expect(option('上衣 / 衬衫')).toBeVisible();
    await option('通勤 / 衬衫').click();
    await expect(option('通勤 / 衬衫')).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.getByText('通勤 / 衬衫', { exact: true })).toBeVisible();
    await expect(titles).toHaveText(['棉麻衬衫', '通勤衬衫']);
    await shot('search');
    await option('确定').click();
    await expect(titles).toHaveText(['通勤衬衫']);
    await expect(trigger).toHaveAccessibleDescription('已启用筛选');
    await trigger.click();
    await expect(option('通勤 / 衬衫')).toBeInViewport({ ratio: 1 });
    await expect(option('确定')).toBeInViewport({ ratio: 1 });
    await shot('selected');
    await search.fill('羽绒服');
    await option('重置').click();
    await expect(search).toHaveValue('');
    await expect(sheet.getByText('全部分类', { exact: true })).toBeVisible();
    await expect(sheet.getByRole('button', { pressed: true })).toHaveCount(0);
    await expect(titles).toHaveText(['通勤衬衫']);
    await option('确定').click();
    await expect(titles).toHaveText(['棉麻衬衫', '通勤衬衫']);
  });

  test(`衣物分类分组点选、搜索和提交 ${width} ${theme}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    await page.emulateMedia({ colorScheme: theme });
    const { trigger, dialog, option, writes } = await openEditor(page, apiMock, groups);
    const shot = async kind => {
      await waitForMotion(page);
      await page.screenshot({ path: `artifacts/wardrobe-picker/${width}-${theme}-${kind}.png` });
    };
    await page.getByRole('textbox', { name: '名称', exact: true }).fill('短款羽绒服');
    await trigger.click();
    await expect(dialog.getByText('分类', { exact: true })).toBeVisible();
    await expect(option('未分类')).toHaveCount(0);
    await expect(dialog.getByRole('button', { pressed: true })).toHaveCount(0);
    await shot('open');
    const sweater = option('上衣 / 套头毛衣');
    await expect(sweater.locator('.category-icon')).toBeVisible();
    await expect(option('上衣').locator('.category-icon')).toBeVisible();
    expect((await sweater.boundingBox()).height).toBe(spacing.controlMin);
    const boxes = await Promise.all(['外套', '外套 / 夹克', '外套 / 大衣', '外套 / 羽绒服'].map(name => option(name).boundingBox()));
    for (const [index, box] of boxes.entries()) {
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(spacing.controlMin);
      expect(box.y).toBe(boxes[0].y);
      if (index) expect(box.x).toBeGreaterThan(boxes[index - 1].x);
    }
    await option('外套 / 羽绒服').click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toHaveText('外套 / 羽绒服');
    await shot('form');
    await trigger.click();
    await expect(option('外套 / 羽绒服')).toHaveAttribute('aria-pressed', 'true');
    await expect(option('未分类')).toHaveCount(0);
    await shot('selected');
    const search = dialog.getByRole('textbox', { name: '搜索分类' });
    await search.fill('没有这个分类');
    await expect(dialog.getByText('没有匹配的分类')).toBeVisible();
    await search.fill('运动服');
    await expect(option('上衣 / 卫衣')).toHaveCount(0);
    await expect(option('运动服 / 卫衣')).toBeVisible();
    await shot('search');
    await option('清空搜索').click();
    await expect(option('上衣 / 卫衣')).toBeVisible();
    await option('关闭').click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toHaveText('外套 / 羽绒服');
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('模拟保存失败');
    expect(writes).toEqual([expect.objectContaining({ name: '短款羽绒服', categoryId: childId })]);
  });
}

test('320px 窄屏下完整分类树保留四字名称，搜索末项后再打开能定位选中项', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const categories = groups.map((row, i) => ({
    ...row,
    children: [
      ...Array.from({ length: (i < 10 ? 11 : 10) - row.children.length }, (_, j) => ({
        id: String(1000 + i * 100 + j), name: '款式' + (j + 1), parentId: row.id, preset: true,
      })),
      ...row.children,
    ],
  }));
  const { trigger, dialog, option } = await openEditor(page, apiMock, categories);
  await trigger.click();
  const sections = dialog.getByRole('group');
  await expect(sections).toHaveCount(13);
  await expect(sections.getByRole('button', { pressed: false })).toHaveCount(153);
  await waitForMotion(page);
  expect((await option('上衣 / 套头毛衣').boundingBox()).height).toBe(spacing.controlMin);
  expect((await option('特色服饰').boundingBox()).height).toBe(spacing.controlMin);
  await dialog.getByRole('textbox', { name: '搜索分类' }).fill('旗袍');
  await option('特色服饰 / 旗袍').click();
  await expect(trigger).toHaveText('特色服饰 / 旗袍');
  await trigger.click();
  await expect(option('特色服饰 / 旗袍')).toBeInViewport({ ratio: 1 });
});

test('编辑衣物定位已有分类、选择同名子类与父类、恢复未分类', async ({ page, apiMock }) => {
  const { trigger, dialog, option, writes } = await openEditor(page, apiMock, groups, true);
  await expect(trigger).toHaveText('通勤 / 衬衫');
  await trigger.click();
  await expect(option('通勤 / 衬衫')).toBeInViewport({ ratio: 1 });
  await expect(option('通勤 / 衬衫')).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('textbox', { name: '搜索分类' }).fill('衬衫');
  await expect(option('通勤 / 衬衫')).toBeVisible();
  await option('上衣 / 衬衫').click();
  await expect(trigger).toHaveText('上衣 / 衬衫');
  await trigger.click();
  await option('外套').click();
  await expect(trigger).toHaveText('外套');
  await trigger.click();
  await option('外套').click();
  await expect(trigger).toHaveText('未分类');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('模拟保存失败');
  expect(writes[0]).toEqual({ categoryId: null });
});

test('只有一级分类时并排点选，取消搜索不改表单', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 360, height: 720 });
  const { trigger, dialog, option } = await openEditor(page, apiMock, groups.map(row => ({ ...row, children: [] })));
  await trigger.click();
  await waitForMotion(page);
  const [first, second] = await Promise.all([option('上衣').boundingBox(), option('下装').boundingBox()]);
  expect(second.y).toBe(first.y);
  expect(second.x).toBeGreaterThan(first.x);
  await option('下装').click();
  await expect(trigger).toHaveText('下装');
  await trigger.click();
  await dialog.getByRole('textbox', { name: '搜索分类' }).fill('上衣');
  await option('关闭').click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toHaveText('下装');
});

test('无衣物分类时保留未分类且不显示搜索', async ({ page, apiMock }) => {
  const { trigger, dialog, option } = await openEditor(page, apiMock, []);
  await trigger.click();
  await expect(dialog.getByText('暂无分类')).toBeVisible();
  await expect(dialog.getByRole('textbox')).toHaveCount(0);
  await expect(option('未分类')).toHaveCount(0);
  await option('关闭').click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toHaveText('未分类');
});

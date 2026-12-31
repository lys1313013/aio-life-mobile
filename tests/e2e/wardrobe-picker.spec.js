const { wardrobePage } = require('./support/wardrobe-page');
const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');
const { stableBox } = require('./support/geometry');
const spacing = require('../../src/styles/spacing.json');
const { roles, weights } = require('../../src/styles/typography.json');
const themes = require('../../src/theme.json');

const childId = '9223372036854775806';
const tileHeight = spacing.controlMin + spacing.compactRowMin + 2 * spacing.hairline;
const icons = {
  上衣: 'shirt', 下装: 'pants', 鞋子: 'shoe', 配饰: 'accessory', 外套: 'jacket',
  包袋: 'lucide-lab:bag-hand', 首饰: 'lucide:crown', 特色服饰: 'lucide-lab:coat-hanger',
  T恤: 'shirt', 衬衫: 'shirt', 卫衣: 'shirt', 薄针织衫: 'lucide-lab:sweater', 套头毛衣: 'lucide-lab:sweater',
  开衫: 'icon-park-outline:clothes-cardigan', 牛仔裤: 'pants', 休闲裤: 'pants', 裙子: 'skirt',
  运动鞋: 'shoe', 皮鞋: 'shoe', 拖鞋: 'shoe', 帽子: 'hat', 围巾: 'scarf', 手表: 'watch',
  夹克: 'jacket', 大衣: 'coat', 羽绒服: 'down', 连衣裙: 'lucide-lab:dress', 睡衣: 'icon-park-outline:clothes-cardigan',
  背心: 'lucide-lab:vest', 运动裤: 'icon-park-outline:clothes-pants-sweat', 打底衫: 'lucide-lab:shirt-long-sleeve',
  双肩包: 'icon-park-outline:backpack', 手提包: 'lucide-lab:bag-hand', 项链: 'lucide:heart', 耳环: 'lucide:sparkle',
  汉服: 'lucide-lab:dress', 旗袍: 'lucide-lab:dress',
};
const groups = [
  ['上衣', 'T恤', '衬衫', '卫衣', '薄针织衫', '套头毛衣', '开衫'], ['下装', '牛仔裤', '休闲裤', '裙子'],
  ['鞋子', '运动鞋', '皮鞋', '拖鞋'], ['配饰', '帽子', '围巾', '手表'],
  ['外套', '夹克', '大衣', '羽绒服'], ['连身装', '连衣裙'], ['家居服', '睡衣'],
  ['运动服', '背心', '卫衣', '运动裤', '跑步短裤', '秋冬户外长距离跑步训练服'],
  ['内搭', '打底衫'], ['通勤', '衬衫'],
  ['包袋', '双肩包', '手提包'], ['首饰', '项链', '耳环'], ['特色服饰', '汉服', '旗袍'],
].map(([name, ...children], index) => ({
  id: String(index + 1), name, parentId: null, preset: name !== '通勤', icon: icons[name] || null,
  children: children.map((label, offset) => ({
    id: label === '羽绒服' ? childId : String(100 + index * 10 + offset),
    preset: name !== '通勤', icon: name === '通勤' ? 'lucide-lab:tie' : icons[label] || null,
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

async function expectGroup(dialog, name) {
  await expect(dialog.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
  const group = dialog.getByRole('group', { name, exact: true });
  const viewport = dialog.locator('.options');
  await expect.poll(async () => Math.abs((await group.boundingBox()).y - (await viewport.boundingBox()).y))
    .toBeLessThan(0.5);
}

async function expectHighlight(dialog, name) {
  const tab = dialog.getByRole('tab', { name, exact: true });
  const highlight = dialog.locator('.category-side-active');
  await expect(highlight).toHaveCount(1);
  await expect.poll(async () => {
    const [row, fill] = await Promise.all([tab.boundingBox(), highlight.boundingBox()]);
    return Math.abs((row.y + row.height / 2) - (fill.y + fill.height / 2));
  }).toBeLessThan(0.5);
}

async function openGroup(dialog, name) {
  await dialog.getByRole('tab', { name, exact: true }).click();
  await expectGroup(dialog, name);
}

const rgb = hex => 'rgb(' + hex.slice(1).match(/../g).map(pair => parseInt(pair, 16)).join(', ') + ')';

async function expectOutline(button, theme = 'light') {
  const choice = button.locator('.selected');
  await expect(choice).toHaveCSS('border-width', spacing.hairline + 'px');
  await expect(choice).toHaveCSS('border-color', rgb(themes[theme].tabSelectedColor));
  await expect(choice).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(choice.locator('.ink')).toHaveCSS('color', rgb(themes[theme].navigationColor));
  await expect(button.locator('.mark')).toHaveCount(0);
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`衣橱按类型切页，季节与分类一起确认，重置保留关键词 ${width} ${theme}`, async ({ page, apiMock }) => {
    const height = width === 390 ? 844 : 960;
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme });
    const items = [
      { id: '51', name: '棉麻衬衫', categoryId: '101', categoryName: '衬衫', season: ['春'], purchasePrice: 100.01 },
      { id: '52', name: '通勤衬衫', categoryId: '190', categoryName: '衬衫', season: ['春'], purchasePrice: 129.01 },
      { id: '53', name: '短袖衬衫', categoryId: '190', categoryName: '衬衫', season: ['夏'], purchasePrice: 100 },
      { id: '54', name: '轻薄夹克', categoryId: '140', categoryName: '夹克', season: ['春', '秋'], purchasePrice: 200 },
    ];
    await prepare(page, apiMock, groups, {
      'GET /api/wardrobe/items': request => ok(wardrobePage(items, request)),
    });
    await page.goto('/#/pages/goods/wardrobe');
    const titles = page.locator('.wardrobe-page-active .item-title');
    await expect(titles).toHaveCount(items.length);
    const summary = page.locator('.wardrobe-page-active .metric-number');
    const trigger = page.getByRole('button', { name: '筛选', exact: true });
    const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
    const option = name => sheet.getByRole('button', { name, exact: true });
    const search = sheet.getByRole('textbox', { name: '搜索分类' });
    const shot = async state => {
      await waitForMotion(page);
      await page.screenshot({ path: `artifacts/wardrobe-filter/${width}-${theme}-${state}.png` });
    };
    const types = page.getByRole('group', { name: '衣物类型筛选', exact: true });
    await expect(types.getByRole('button')).toHaveText(['全部', '上衣 / 衬衫', '夹克', '通勤 / 衬衫']);
    await expect(types.getByRole('button', { name: '全部' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('group', { name: '衣物季节筛选' })).toHaveCount(0);
    await trigger.click();
    const seasons = page.getByRole('group', { name: '衣物季节筛选', exact: true });
    const spring = seasons.getByRole('button', { name: '筛选春季衣物' });
    await expect(seasons.locator('.category-tab-leading img')).toHaveCount(4);
    await expect.poll(() => seasons.evaluate(group => {
      const images = Array.from(group.querySelectorAll('.category-tab-leading img'));
      return new Set(images.filter(image => image.naturalWidth > 0).map(image => image.src)).size;
    })).toBe(4);
    const springIcon = spring.locator('.category-tab-leading img');
    const unselectedSrc = await springIcon.getAttribute('src');
    const highlights = seasons.locator('.category-glass-lens');
    const selectedColor = rgb(themes[theme].tabSelectedColor);
    async function expectSelection(button) {
      const lens = button.locator('.category-glass-lens');
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await expect(button.locator('.category-tab-label')).toHaveCSS('color', selectedColor);
      await expect(button.locator('.category-tab-label')).toHaveCSS('font-weight', String(weights.strong));
      await expect(lens).toBeVisible();
      await waitForMotion(page);
      const [tab, highlight] = await Promise.all([stableBox(button), stableBox(lens)]);
      expect(highlight.x).toBeCloseTo(tab.x + spacing.detail, 0);
      expect(highlight.width).toBeCloseTo(tab.width - 2 * spacing.detail, 0);
    }
    await expect(summary).toHaveText(['¥ 529.02', '4']);
    await expect(seasons.locator('.category-glass-surface')).toHaveCount(0);
    await expect(highlights).toHaveCount(0);
    await spring.click();
    await expectSelection(spring);
    await expect(springIcon).not.toHaveAttribute('src', unselectedSrc);
    await expect(summary).toHaveText(['¥ 529.02', '4']);
    await option('确定').click();
    await expect(summary).toHaveText(['¥ 429.02', '3']);
    await expect(trigger).toHaveAccessibleDescription('已启用筛选');
    await trigger.click();
    await expectSelection(spring);
    const tabs = seasons.getByRole('button');
    await expect(tabs).toHaveCount(4);
    const boxes = await Promise.all((await tabs.all()).map(tab => stableBox(tab)));
    for (const box of boxes) {
      expect(box.width).toBeCloseTo(boxes[0].width, 0);
      expect(box.height).toBeGreaterThanOrEqual(spacing.controlMin);
    }
    const list = await stableBox(sheet.locator('.picker-main'));
    expect(boxes[0].x).toBeCloseTo(list.x, 0);
    expect(boxes[3].x + boxes[3].width).toBeCloseTo(list.x + list.width, 0);
    await page.screenshot({ path: `artifacts/wardrobe-filter/${width}-${theme}-season.png` });
    const autumn = seasons.getByRole('button', { name: '筛选秋季衣物' });
    await autumn.click();
    await expectSelection(autumn);
    await expectSelection(spring);
    await expect(highlights).toHaveCount(2);
    await expect(seasons.locator('.category-glass-surface')).toHaveCount(0);
    await expect(titles).toHaveText(['棉麻衬衫', '通勤衬衫', '轻薄夹克']);
    await expect(summary).toHaveText(['¥ 429.02', '3']);
    await page.screenshot({ path: `artifacts/wardrobe-filter/${width}-${theme}-multi-season.png` });
    await spring.click();
    await expect(spring).toHaveAttribute('aria-pressed', 'false');
    await expect(springIcon).toHaveAttribute('src', unselectedSrc);
    await expect(spring.locator('.category-glass-lens')).toHaveCount(0);
    await expect(spring.locator('.category-tab-label')).toHaveCSS('font-weight', String(weights.regular));
    await option('确定').click();
    await expect(titles).toHaveText(['轻薄夹克']);
    await expect(summary).toHaveText(['¥ 200', '1']);
    await trigger.click();
    await spring.click();
    await option('确定').click();
    await page.getByRole('button', { name: '展开搜索' }).click();
    await page.getByRole('searchbox', { name: '搜索衣物' }).fill('衬衫');
    await expect(titles).toHaveText(['棉麻衬衫', '通勤衬衫']);
    await trigger.click();
    await expect(sheet.getByText('全部分类', { exact: true })).toBeVisible();
    await shot('open');
    expect((await option('上衣 / 套头毛衣').boundingBox()).height).toBe(tileHeight);
    const panel = await sheet.boundingBox();
    expect(panel.width).toBeLessThanOrEqual(Math.min(width, 480));
    expect(panel.height).toBe(height === 844 ? 675 : 768);
    expect(panel.y + panel.height).toBeCloseTo(height, 0);
    await search.fill('衬衫');
    await expect(option('上衣 / 衬衫')).toBeVisible();
    await expect(option('上衣 / 衬衫')).toHaveText('上衣 / 衬衫');
    await expect(option('上衣')).toHaveCount(0);
    expect((await option('上衣 / 衬衫').boundingBox()).width).toBe(panel.width - spacing.modal * 2);
    await option('通勤 / 衬衫').click();
    await expect(option('通勤 / 衬衫')).toHaveAttribute('aria-pressed', 'true');
    await expectOutline(option('通勤 / 衬衫'), theme);
    await expect(sheet.locator('[aria-live="polite"]')).toBeVisible();
    await expect(sheet.locator('[aria-live="polite"]')).toHaveText('衬衫');
    await expect(titles).toHaveText(['棉麻衬衫', '通勤衬衫']);
    await expect(summary).toHaveText(['¥ 229.02', '2']);
    await shot('search');
    await option('确定').click();
    await expect(titles).toHaveText(['通勤衬衫']);
    await expect(trigger).toHaveAccessibleDescription('已启用筛选');
    await expect(trigger.locator('.filter-trigger-dot')).toHaveCSS('background-color', selectedColor);
    await expect(summary).toHaveText(['¥ 129.01', '1']);
    await expect(types.getByRole('button', { name: '通勤 / 衬衫' })).toHaveAttribute('aria-pressed', 'true');
    await trigger.click();
    await expect(tabs).toHaveText(['春', '夏', '秋', '冬']);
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
    await expect(titles).toHaveText(['棉麻衬衫', '通勤衬衫', '短袖衬衫']);
    await expect(summary).toHaveText(['¥ 329.02', '3']);
    await expect(trigger.locator('.filter-trigger-dot')).toHaveCount(0);
    await trigger.click();
    await expect(autumn).toHaveAttribute('aria-pressed', 'false');
    await expect(spring).toHaveAttribute('aria-pressed', 'false');
    const winter = seasons.getByRole('button', { name: '筛选冬季衣物' });
    await winter.click();
    await expectSelection(winter);
    await expect(summary).toHaveText(['¥ 329.02', '3']);
    await expect(highlights).toHaveCount(1);
    await option('确定').click();
    await expect(page.getByText('没有符合筛选条件的衣物')).toBeVisible();
    await expect(summary).toHaveText(['¥ 0', '0']);
    await expect(page.getByRole('button', { name: '清除筛选' })).toHaveCount(0);
    await trigger.click();
    await option('重置').click();
    await option('确定').click();
    await expect(summary).toHaveText(['¥ 329.02', '3']);
    await expect(titles).toHaveText(['棉麻衬衫', '通勤衬衫', '短袖衬衫']);
    await expect(trigger.locator('.filter-trigger-dot')).toHaveCount(0);
    await trigger.click();
    await expect(highlights).toHaveCount(0);
    await expect(seasons.getByRole('button', { pressed: true })).toHaveCount(0);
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
    await expect(sweater.locator('.garment')).toBeVisible();
    await expect(option('上衣').locator('.parent-preview')).toBeVisible();
    const cellHeight = (await sweater.boundingBox()).height;
    expect(cellHeight).toBe(tileHeight);
    const heading = await option('上衣').boundingBox();
    const boxes = await Promise.all(['T恤', '衬衫', '卫衣', '薄针织衫'].map(name => option('上衣 / ' + name).boundingBox()));
    expect(heading.height).toBe(spacing.controlMin);
    expect(boxes[0].y).toBe(heading.y + heading.height);
    expect(boxes[0].x).toBe(heading.x);
    expect(boxes[3].x + boxes[3].width).toBe(heading.x + heading.width);
    for (const [index, box] of boxes.entries()) {
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(spacing.controlMin);
      expect(box.y).toBe(boxes[0].y);
      if (index) expect(box.x).toBeGreaterThan(boxes[index - 1].x);
    }
    expect((await sweater.boundingBox()).y).toBe(boxes[0].y + cellHeight);
    await openGroup(dialog, '外套');
    const outerwear = await option('外套').boundingBox();
    expect(outerwear.height).toBe(spacing.controlMin);
    for (const [index, name] of ['夹克', '大衣', '羽绒服'].entries()) {
      const box = await option('外套 / ' + name).boundingBox();
      expect(box.y).toBe(outerwear.y + outerwear.height);
      expect(box.x).toBe(boxes[index].x);
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(spacing.controlMin);
    }
    await option('外套 / 羽绒服').click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toHaveText('羽绒服');
    await shot('form');
    await trigger.click();
    await expect(option('外套 / 羽绒服')).toHaveAttribute('aria-pressed', 'true');
    await expectOutline(option('外套 / 羽绒服'), theme);
    await expect(option('未分类')).toHaveCount(0);
    await shot('selected');
    await expect(option('外套')).toBeInViewport({ ratio: 1 });
    await expect(option('外套 / 羽绒服')).toBeInViewport({ ratio: 1 });
    await expect(dialog.locator('[aria-live="polite"]')).toHaveText('羽绒服');
    const search = dialog.getByRole('textbox', { name: '搜索分类' });
    await search.fill('没有这个分类');
    await expect(dialog.getByText('没有匹配的分类')).toBeVisible();
    await search.fill('运动服');
    await expect(option('上衣 / 卫衣')).toHaveCount(0);
    await expect(option('运动服 / 卫衣')).toBeVisible();
    await shot('search');
    await option('清空搜索').click();
    await expectGroup(dialog, '外套');
    await openGroup(dialog, '上衣');
    await expect(option('上衣 / 卫衣')).toBeVisible();
    await option('关闭').click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toHaveText('羽绒服');
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('模拟保存失败');
    expect(writes).toEqual([expect.objectContaining({ name: '短款羽绒服', categoryId: childId })]);
  });
}

test('衣橱排序随分类一起确认，关闭丢弃草稿，重置恢复默认顺序', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const items = [
    { id: '61', name: '白衬衫', categoryId: '101', rating: 2, purchasePrice: 100 },
    { id: '62', name: '蓝衬衫', categoryId: '101', rating: 5, purchasePrice: 70 },
    { id: '63', name: '灰夹克', categoryId: '140', rating: 4, purchasePrice: 80 },
  ];
  const reads = [];
  await prepare(page, apiMock, groups, {
    'GET /api/wardrobe/items': request => {
      reads.push(new URL(request.url()).searchParams.get('sort'));
      return ok(wardrobePage(items, request));
    },
  });
  await page.goto('/#/pages/goods/wardrobe');
  const titles = page.locator('.wardrobe-page-active .item-title');
  const original = items.map(item => item.name);
  const trigger = page.getByRole('button', { name: '筛选', exact: true });
  const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
  const button = name => sheet.getByRole('button', { name, exact: true });
  const rating = button('按喜爱度排序');
  const price = button('按价格排序');
  await expect(titles).toHaveText(original);
  await trigger.click();
  for (const option of [rating, price]) {
    await expect(option.locator('.category-icon-image')).toHaveCount(2);
    await expect(option.locator('.category-icon-dot')).toHaveCount(0);
  }
  await rating.click();
  await expect(rating).toHaveAccessibleDescription(/从高到低/);
  await expect(titles).toHaveText(original);
  await button('确定').click();
  await expect(titles).toHaveText(['蓝衬衫', '灰夹克', '白衬衫']);
  await expect(trigger).toHaveAccessibleDescription('已启用筛选');
  await trigger.click();
  await expect(rating).toHaveAttribute('aria-pressed', 'true');
  await rating.click();
  await expect(rating).toHaveAccessibleDescription(/从低到高/);
  await rating.click();
  await expect(rating).toHaveAttribute('aria-pressed', 'false');
  await button('关闭筛选').click();
  await expect(sheet).toBeHidden();
  await expect(titles).toHaveText(['蓝衬衫', '灰夹克', '白衬衫']);
  await trigger.click();
  await expect(rating).toHaveAccessibleDescription(/从高到低/);
  await price.click();
  await expect(rating).toHaveAttribute('aria-pressed', 'false');
  await button('确定').click();
  await expect(titles).toHaveText(['白衬衫', '灰夹克', '蓝衬衫']);
  await trigger.click();
  await price.click();
  await button('上衣 / 衬衫').click();
  await button('确定').click();
  await expect(titles).toHaveText(['蓝衬衫', '白衬衫']);
  await trigger.click();
  await button('重置').click();
  await expect(price).toHaveAttribute('aria-pressed', 'false');
  await button('确定').click();
  await expect(titles).toHaveText(original);
  await expect(trigger.locator('.filter-trigger-dot')).toHaveCount(0);
  expect(reads).toEqual([null, 'RATING_DESC', 'PRICE_DESC', 'PRICE_ASC', null]);
});

test('衣橱先按全量价格排序，触底失败只重试原页，末页停止', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const items = Array.from({ length: 32 }, (_, i) => ({
    id: String(i + 1), name: '衣物' + (i + 1), purchasePrice: i + 1, season: ['春', '秋'], rating: 3,
    brand: i === 31 ? '模拟较长的品牌名称让两列卡片高度不同' : null,
  }));
  const reads = [];
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await prepare(page, apiMock, groups, {
    'GET /api/wardrobe/items': async request => {
      const params = new URL(request.url()).searchParams;
      reads.push([params.get('sort'), params.get('page'), params.get('pageSize')]);
      if (params.get('page') === '2' && reads.length === 3) {
        await pending;
        return { json: { code: 1, message: '模拟续页失败', data: null } };
      }
      return ok(wardrobePage(items, request));
    },
  });
  await page.goto('/#/pages/goods/wardrobe');
  const titles = page.locator('.wardrobe-page-active .item-title');
  await expect(titles.first()).toHaveText('衣物1');
  expect(await titles.count()).toBeLessThan(30);
  await page.getByRole('button', { name: '筛选', exact: true }).click();
  await page.getByRole('button', { name: '按价格排序' }).click();
  await page.getByRole('button', { name: '确定', exact: true }).click();
  await expect(titles.first()).toHaveText('衣物32');
  await expect(page.locator('.wardrobe-page-active .metric-number')).toHaveText(['¥ 528', '32']);
  await expect(page.getByRole('dialog', { name: '筛选' })).toBeHidden();
  await page.mouse.move(180, 460);
  await page.mouse.wheel(0, 10000);
  const active = page.locator('.wardrobe-page-active');
  // 续页骨架和追加的衣物都应紧接各自列尾，不在分页边界重新对齐。
  async function expectColumnGaps() {
    await expect(active.locator('.goods-pending')).toHaveCount(0);
    const boxes = await active.locator('.item-card').evaluateAll(cards => cards.slice(-4).map(card => {
      const { left, top, bottom } = card.getBoundingClientRect();
      return { left, top, bottom };
    }));
    expect(boxes).toHaveLength(4);
    expect(boxes[2].top).not.toBeCloseTo(boxes[3].top, 0);
    for (const box of boxes.slice(2)) {
      const previous = boxes.slice(0, 2).find(row => Math.abs(row.left - box.left) < 1);
      expect(box.top - previous.bottom).toBeCloseTo(spacing.section, 0);
    }
  }
  try {
    await expect(active.locator('.item-skeleton')).toHaveCount(2);
    await expect(active.locator('.loading-track')).toHaveCount(0);
    await expect(titles.last()).toHaveText('衣物3');
    await expectColumnGaps();
  } finally { release(); }
  await expect(page.getByText('模拟续页失败')).toBeVisible();
  await expect(titles.last()).toHaveText('衣物3');
  await page.getByRole('button', { name: '重试加载' }).click();
  await expect(titles.last()).toHaveText('衣物1');
  await expectColumnGaps();
  await page.mouse.move(180, 460);
  await page.mouse.wheel(0, 10000);
  await expect(titles.last()).toBeInViewport();
  // 回收屏外卡片后，从末页滚回第一行，逐段验证完整排序，包含失败恢复后追加的两件。
  const expected = items.map(item => item.name).reverse();
  const seen = new Set();
  for (let step = 0; step < items.length; step++) {
    const names = await titles.allTextContents();
    const start = expected.indexOf(names[0]);
    expect(names).toEqual(expected.slice(start, start + names.length));
    names.forEach(name => seen.add(name));
    if (!start) break;
    await page.mouse.wheel(0, -540);
    await expect(titles.first()).not.toHaveText(names[0]);
  }
  expect(seen.size).toBe(expected.length);
  expect(reads).toEqual([
    [null, '1', '30'], ['PRICE_DESC', '1', '30'], ['PRICE_DESC', '2', '30'], ['PRICE_DESC', '2', '30'],
  ]);
});

test('衣物分类只显示选中胶囊，翻页高亮跟手，标签栏按可用宽度切换滚动和翻页', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const types = groups.slice(0, 3).flatMap(group => group.children);
  const rows = types.map(({ id, name }) => ({ id, categoryId: id, name, season: ['春'], purchasePrice: 12.25 }));
  await prepare(page, apiMock, groups, {
    'GET /api/wardrobe/items': request => ok(wardrobePage(rows, request)),
  });
  await page.goto('/#/pages/goods/wardrobe');
  const tabs = page.getByRole('group', { name: '衣物类型筛选' });
  const tab = name => tabs.getByRole('button', { name, exact: true });
  const lens = tabs.locator('.category-glass-lens');
  const strip = page.locator('.wardrobe .horizontal-native');
  async function expectSelectionOnly() {
    await expect(page.locator('.wardrobe .category-glass-frame')).toHaveCount(0);
    const overlay = tabs.locator('.category-glass-overlay');
    await expect(overlay).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(overlay).toHaveCSS('background-image', 'none');
    await expect(overlay).toHaveCSS('box-shadow', 'none');
    await expect(lens).toHaveCSS('box-shadow', /inset/);
    await expect(page.locator('.page-navigation .navigation-title')).toHaveCount(0);
  }
  await expect(tabs.getByRole('button')).toHaveCount(types.length + 1);
  await expect(tab(types.at(-1).name)).not.toBeInViewport();
  await expect(lens).toBeVisible();
  const metrics = page.locator('.wardrobe-page-active .summary');
  const summary = await stableBox(metrics);
  await expectSelectionOnly();
  const frame = await stableBox(strip);
  expect(frame.x).toBeCloseTo(summary.x, 0);
  expect(frame.width).toBeCloseTo(summary.width, 0);
  expect(frame.height).toBe(spacing.controlMin);
  expect(summary.y).toBeGreaterThanOrEqual(frame.y + frame.height);

  const pager = await stableBox(page.locator('.wardrobe-pager'));
  expect(pager.y).toBeCloseTo(summary.y, 0);
  const grid = page.locator('.wardrobe-page-active .item-grid').first();
  expect((await stableBox(grid)).y).toBeCloseTo(summary.y + summary.height + spacing.section, 0);
  const start = await stableBox(lens);
  const next = await stableBox(tab(types[0].name));
  expect(start.height).toBe(spacing.compactRowMin - spacing.detail);
  expect(start.x).toBeCloseTo(frame.x + spacing.detail, 0);
  expect(start.y + start.height / 2).toBeCloseTo(frame.y + frame.height / 2, 0);
  expect(next.height).toBeGreaterThanOrEqual(spacing.controlMin);
  await page.screenshot({ path: info.outputPath('all.png') });
  const x = pager.x + pager.width * 0.75, y = summary.y + summary.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  try {
    await page.mouse.move(x - pager.width / 3, y, { steps: 8 });
    await expect.poll(async () => (await lens.boundingBox()).x)
      .toBeCloseTo(start.x + (next.x + spacing.detail - start.x) / 3, 0);
    const moving = await stableBox(metrics);
    expect(moving.x).toBeCloseTo(summary.x - pager.width / 3, 0);
    expect((await stableBox(grid)).x).toBeCloseTo(moving.x, 0);
    await expect(page.locator('.wardrobe-content:not(.wardrobe-page-active) .metric-number')).toHaveText(['¥ 12.25', '1']);
    await page.screenshot({ path: info.outputPath('wardrobe-summary-swipe.png') });
    await expect(tab('全部')).toHaveAttribute('aria-pressed', 'true');
    await page.mouse.move(x, y, { steps: 8 });
  } finally {
    await page.mouse.up();
  }
  await expect.poll(async () => (await lens.boundingBox()).x).toBeCloseTo(start.x, 0);
  const dragTabs = async () => {
    const box = await stableBox(strip);
    await page.mouse.move(box.x + box.width - 32, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 32, box.y + box.height / 2, { steps: 10 });
    await page.mouse.up();
  };
  await dragTabs();
  await expect(tab('全部')).not.toBeInViewport();
  await expect(tab('全部')).toHaveAttribute('aria-pressed', 'true');
  expect(await stableBox(strip)).toEqual(frame);

  // 全部与第一个分类共用起点。手动拖远后翻页也要把高亮带回可见区域。
  await page.mouse.move(x, y);
  await page.mouse.wheel(120, 0);
  await expect(tab(types[0].name)).toHaveAttribute('aria-pressed', 'true');
  await expect(lens).toBeInViewport({ ratio: 1 });
  await expect.poll(async () => (await lens.boundingBox()).x).toBeCloseTo(next.x + spacing.detail, 0);
  await expect(page.getByRole('button', { name: '清除筛选' })).toHaveCount(0);
  await expectSelectionOnly();
  const selectedItem = page.locator('.wardrobe-page-active .item-title');
  await expect(selectedItem).toHaveText([types[0].name]);
  await expect(selectedItem).toBeInViewport({ ratio: 1 });
  await waitForMotion(page);
  await page.screenshot({ path: info.outputPath('filtered.png') });

  await page.setViewportSize({ width: 1024, height: 844 });
  await expect(tab('全部')).toBeInViewport({ ratio: 1 });
  await expect(tab(types.at(-1).name)).toBeInViewport({ ratio: 1 });
  await expectSelectionOnly();
  expect((await stableBox(lens)).height).toBe(start.height);
  expect((await stableBox(tab('全部'))).height).toBe(frame.height);
  await dragTabs();
  await expect(tab(types[1].name)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.wardrobe-page-active .item-title')).toHaveText([types[1].name]);
});

test('衣物类型包含后页分类，横滑切换时保留各页列表和滚动位置', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const rows = Array.from({ length: 31 }, (_, i) => ({
    id: String(i + 1), name: '衬衫' + (i + 1), categoryId: '101', season: ['春'], purchasePrice: 10,
  }));
  rows.push({ id: '32', name: '短羽绒服', categoryId: childId, season: ['冬'], purchasePrice: 200 });
  const reads = [];
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await prepare(page, apiMock, groups, {
    'GET /api/wardrobe/items': async request => {
      const params = new URL(request.url()).searchParams;
      reads.push([params.get('categoryId'), params.get('page')]);
      if (params.get('categoryId') === '101' && params.get('page') === '1') await pending;
      return ok(wardrobePage(rows, request));
    },
  });
  await page.goto('/#/pages/goods/wardrobe');
  const types = page.getByRole('group', { name: '衣物类型筛选' });
  const titles = page.locator('.wardrobe-page-active .item-title');
  const summary = page.locator('.wardrobe-page-active .metric-number');
  await expect(titles.first()).toHaveText('衬衫1');
  expect(await titles.count()).toBeLessThan(30);
  await expect(types.getByRole('button')).toHaveText(['全部', '衬衫', '羽绒服']);
  await types.getByRole('button', { name: '羽绒服' }).click();
  await expect(titles).toHaveText(['短羽绒服']);
  const trigger = page.getByRole('button', { name: '筛选', exact: true });
  await expect(trigger).toBeVisible();
  await expect(trigger).not.toHaveAccessibleDescription('已启用筛选');
  await expect(trigger.locator('.filter-trigger-dot')).toHaveCount(0);
  await expect(summary).toHaveText(['¥ 200', '1']);
  await expect(titles.first()).toBeInViewport({ ratio: 1 });
  const pager = page.locator('.wardrobe-pager');
  await pager.hover();
  await page.mouse.wheel(-160, 0);
  try {
    await expect(types.getByRole('button', { name: '衬衫' })).toHaveAttribute('aria-pressed', 'true');
    const listState = page.locator('.wardrobe-page-active .page-state');
    await expect(listState).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('.wardrobe-page-active .metric-skeleton')).toHaveCount(2);
    await expect(titles.first()).toHaveText('衬衫1');
    await expect(listState.locator('.loading-spinner, .loading-track')).toHaveCount(0);
  } finally {
    release();
  }
  await expect(summary).toHaveText(['¥ 310', '31']);
  await expect(titles.first()).toBeInViewport({ ratio: 1 });
  await page.mouse.wheel(0, 10000);
  await expect(titles.last()).toHaveText('衬衫31');
  await page.mouse.wheel(0, 10000);
  await expect(titles.last()).toBeInViewport();
  await types.getByRole('button', { name: '全部' }).click();
  await expect(titles.first()).toHaveText('衬衫1');
  await expect(titles.first()).toBeInViewport({ ratio: 1 });
  await types.getByRole('button', { name: '衬衫' }).click();
  await expect(titles.last()).toHaveText('衬衫31');
  await expect(titles.last()).toBeInViewport();
  expect(reads).toEqual([[null, '1'], [childId, '1'], ['101', '1'], ['101', '2']]);
});

test('衣橱改选季节后，较早的响应不能覆盖新列表或汇总', async ({ page, apiMock }) => {
  const rows = [
    { id: '11', name: '薄衬衫', season: ['春'], purchasePrice: 60 },
    { id: '12', name: '风衣', season: ['春', '秋'], purchasePrice: 210 },
    { id: '13', name: '毛衣', season: ['秋'], purchasePrice: 140 },
    { id: '14', name: '羽绒服', season: ['冬'], purchasePrice: 500 },
  ];
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const springOnly = request => {
    const url = new URL(request.url());
    return url.pathname === '/api/wardrobe/items' && url.searchParams.getAll('season').join() === '春';
  };
  await prepare(page, apiMock, groups, {
    'GET /api/wardrobe/items': async request => {
      if (springOnly(request)) await pending;
      return ok(wardrobePage(rows, request));
    },
  });
  await page.goto('/#/pages/goods/wardrobe');
  const titles = page.locator('.wardrobe-page-active .item-title');
  await expect(titles).toHaveCount(4);
  const first = page.waitForRequest(springOnly);
  const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
  const option = name => sheet.getByRole('button', { name, exact: true });
  async function addSeason(name) {
    await page.getByRole('button', { name: '筛选', exact: true }).click();
    await expect(sheet).toBeVisible();
    // 重开面板时先等入场结束，避免把移动中的季节按钮当作稳定的点击目标。
    await waitForMotion(page);
    await option(name).click();
    await expect(option(name)).toHaveAttribute('aria-pressed', 'true');
    await option('确定').click();
  }
  try {
    await addSeason('筛选春季衣物');
    await first;
    await addSeason('筛选秋季衣物');
    await expect(titles).toHaveText(['薄衬衫', '风衣', '毛衣']);
    const finished = page.waitForEvent('requestfinished', springOnly);
    release();
    await finished;
    await expect(page.locator('.wardrobe-page-active .metric-number')).toHaveText(['¥ 410', '3']);
    await expect(titles).toHaveText(['薄衬衫', '风衣', '毛衣']);
  } finally {
    release();
  }
});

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
  const sections = dialog.getByRole('group', { includeHidden: true });
  await expect(sections).toHaveCount(13);
  await expect(sections.getByRole('button', { pressed: false, includeHidden: true })).toHaveCount(153);
  await expectGroup(dialog, '上衣');
  await waitForMotion(page);
  const tile = option('上衣 / 套头毛衣');
  const content = await dialog.locator('.options').boundingBox();
  expect((await tile.boundingBox()).height).toBe(tileHeight);
  expect((await tile.boundingBox()).width * 3).toBeCloseTo(content.width, 0);
  expect((await tile.locator('.option-name').boundingBox()).height).toBe(roles.label.lineHeight);
  await expect(option('特色服饰')).not.toBeInViewport();
  await dialog.getByRole('textbox', { name: '搜索分类' }).fill('旗袍');
  await option('特色服饰 / 旗袍').click();
  await expect(trigger).toHaveText('旗袍');
  await trigger.click();
  await waitForMotion(page);
  await expect(option('特色服饰 / 旗袍')).toBeInViewport({ ratio: 1 });
  await expectOutline(option('特色服饰 / 旗袍'));
  await expect(option('特色服饰')).toBeInViewport({ ratio: 1 });
  expect((await stableBox(option('特色服饰'))).height).toBeCloseTo(spacing.controlMin, 3);
  expect((await option('特色服饰 / 旗袍').locator('.choice').boundingBox()).height).toBe(tileHeight);
  const current = dialog.getByRole('tab', { name: '特色服饰', selected: true });
  await expect(current).toBeInViewport({ ratio: 1 });
  await expect(current).toHaveText('特色服饰');
  // 左侧末屏只展示完整的分类名称，上一行文字不应露在最上方。
  await expect(dialog.getByRole('tab', { name: '鞋子' }).locator('.category-side-label')).not.toBeInViewport();
  await expect(dialog.getByRole('tab', { name: '配饰' }).locator('.category-side-label')).toBeInViewport({ ratio: 1 });
});

test('左侧分类与右侧滚动同步，浏览不改变选择，一级分类描边贴近名称', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { trigger, dialog, option } = await openEditor(page, apiMock, groups);
  await trigger.click();
  const nav = dialog.getByRole('tablist', { name: '衣物分类导航' });
  const tab = name => nav.getByRole('tab', { name, exact: true });
  const list = dialog.locator('.options');
  await expect(nav.getByRole('tab')).toHaveText(groups.map(group => group.name));
  await expect(dialog.getByRole('button', { name: '展开全部分类' })).toHaveCount(0);
  await waitForMotion(page);
  await expect(nav).toHaveAttribute('aria-orientation', 'vertical');
  await expect(dialog.locator('.navigation')).toHaveCSS('border-width', '0px');
  await expect(dialog.locator('.category-sidebar')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(nav.locator('.category-side-marker, .category-underline')).toHaveCount(0);
  await expectHighlight(dialog, '上衣');
  await expect(dialog.locator('.category-pager')).toHaveCount(0);
  await expect(dialog.getByRole('group')).toHaveCount(groups.length);
  await expect(tab('上衣').locator('.category-tab-label')).toHaveCSS('font-weight', String(weights.strong));
  await expect(tab('下装').locator('.category-tab-label')).toHaveCSS('font-weight', String(weights.regular));
  const side = await stableBox(dialog.locator('.navigation'));
  const content = await stableBox(list);
  expect(side.x + side.width + spacing.inline).toBeCloseTo(content.x, 0);
  expect(side.y).toBeCloseTo(content.y, 0);
  expect(side.height).toBeCloseTo(content.height, 0);
  expect(side.height).toBe(groups.length * spacing.controlMin);
  await expect(tab('特色服饰')).toBeInViewport({ ratio: 1 });
  const top = content.y;
  const headingAtTop = async name => {
    await expectGroup(dialog, name);
    await expect.poll(async () => (await option(name).boundingBox()).y).toBeCloseTo(top, 0);
  };
  const expectHeadingPreview = async (name, child) => {
    const preview = option(name).locator('.parent-preview');
    await expect(preview).toHaveCSS('width', '18px');
    await expect(preview).toHaveCSS('height', '18px');
    const image = preview.locator('img');
    await expect.poll(() => image.evaluate(node => node.naturalWidth)).toBeGreaterThan(0);
    await expect(option(name + ' / ' + child).locator('.garment img')).toHaveAttribute('src', await image.getAttribute('src'));
  };
  await tab('下装').click();
  await headingAtTop('下装');
  await expectHighlight(dialog, '下装');
  await expect(tab('上衣')).toBeInViewport({ ratio: 1 });
  await list.hover();
  await page.mouse.wheel(0, spacing.controlMin + tileHeight + spacing.inline);
  await headingAtTop('鞋子');
  await tab('下装').click();
  await headingAtTop('下装');
  await tab('下装').press('End');
  await headingAtTop('特色服饰');
  await expectHeadingPreview('特色服饰', '汉服');
  await expect(tab('首饰')).toBeInViewport({ ratio: 1 });
  await tab('首饰').click();
  await headingAtTop('首饰');
  await expectHeadingPreview('首饰', '项链');
  await expect(dialog.getByRole('button', { pressed: true })).toHaveCount(0);
  await option('首饰').click();
  await expect(trigger).toHaveText('首饰');
  await trigger.click();
  const parent = option('首饰');
  await expect(parent).toHaveAttribute('aria-pressed', 'true');
  await expect(parent).toBeInViewport({ ratio: 1 });
  await expectOutline(parent);
  await expect(parent.locator('.parent-label .parent-preview')).toBeVisible();
  await expect(parent.locator('.parent-label')).toHaveText('首饰');
  await expect(dialog.getByRole('textbox', { name: '搜索分类' })).toBeVisible();
  await dialog.getByRole('textbox', { name: '搜索分类' }).fill('牛仔裤');
  await expect(nav).toHaveCount(0);
  await expect(option('下装 / 牛仔裤')).toBeInViewport({ ratio: 1 });
  await option('清空搜索').click();
  await expect(tab('首饰')).toHaveAttribute('aria-selected', 'true');
  await expect(tab('首饰')).toBeInViewport({ ratio: 1 });
  await expect(parent).toBeInViewport({ ratio: 1 });
  await parent.click();
  await expect(trigger).toHaveText('无');
});

test('款式区连续上下滑动，跨组时左栏跟随，横滑和回拖不触发选择', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { trigger, dialog, option } = await openEditor(page, apiMock, groups);
  await trigger.click();
  await waitForMotion(page);
  const panel = await stableBox(dialog.locator('.options'));
  const first = dialog.getByRole('group', { name: '上衣' });
  const second = dialog.getByRole('group', { name: '下装' });
  const touch = await page.context().newCDPSession(page);
  const move = (type, x, y) => touch.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x: panel.x + x * panel.width, y: panel.y + y * panel.height }],
  });
  try {
    await move('touchStart', .85, .5);
    for (const x of [.75, .6, .45, .3, .2]) await move('touchMove', x, .5);
    await move('touchEnd');
    await expectGroup(dialog, '上衣');
    expect((await first.boundingBox()).x).toBeCloseTo(panel.x, 0);
    await expect(second).toBeInViewport({ ratio: 1 });

    // 以第一组的实际高度作为滑动距离，面板增高不应让手指越过第二组。
    const distance = (await second.boundingBox()).y - panel.y + spacing.modal;
    const drag = portion => move('touchMove', .5, .85 - portion * distance / panel.height);
    await move('touchStart', .5, .85);
    for (const portion of [.14, .28, .42, .56]) await drag(portion);
    await expect.poll(async () => (await first.boundingBox()).y).toBeLessThan(panel.y - tileHeight);
    const a = await stableBox(first), b = await second.boundingBox();
    expect(b.x).toBeCloseTo(a.x, 0);
    expect(b.y).toBeCloseTo(a.y + a.height + spacing.inline, 0);
    expect(b.y).toBeGreaterThan(panel.y);
    for (const portion of [.7, .84, .92, 1]) await drag(portion);
    await expect(dialog.getByRole('tab', { name: '下装' })).toHaveAttribute('aria-selected', 'true');
    await expect(option('下装 / 休闲裤')).toBeInViewport({ ratio: 1 });
    for (const portion of [.86, .66, .46, .26, .06, -.1]) await drag(portion);
    await move('touchEnd');
    await expectGroup(dialog, '上衣');
  } finally {
    await touch.detach();
  }
  await expect(dialog.getByRole('button', { pressed: true })).toHaveCount(0);
  await expect(option('上衣 / 衬衫')).toBeInViewport({ ratio: 1 });
  await option('上衣 / 衬衫').click();
  await expect(trigger).toHaveText('衬衫');
});

test('长分组可滚到末项，重按左栏回组首，重新打开定位已选款式', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  const categories = structuredClone(groups);
  categories[0].children.push(...Array.from({ length: 30 }, (_, index) => ({
    id: String(900 + index), name: '新款' + index, parentId: '1', preset: false, children: [],
  })));
  const { trigger, dialog, option } = await openEditor(page, apiMock, categories);
  await trigger.click();
  await waitForMotion(page);
  const list = dialog.locator('.options');
  const top = (await stableBox(list)).y;
  await list.hover();
  await page.mouse.wheel(0, tileHeight * 2);
  await expect.poll(async () => (await option('上衣').boundingBox()).y).toBeLessThan(top - tileHeight);
  await expect(dialog.getByRole('tab', { name: '上衣' })).toHaveAttribute('aria-selected', 'true');
  await openGroup(dialog, '上衣');
  await openGroup(dialog, '下装');
  await openGroup(dialog, '上衣');
  await list.hover();
  await page.mouse.wheel(0, tileHeight * 7);
  const last = option('上衣 / 新款29');
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(option('下装')).toBeInViewport({ ratio: 1 });
  await last.click();
  await expect(trigger).toHaveText('新款29');
  await trigger.click();
  await expect(last).toHaveAttribute('aria-pressed', 'true');
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole('tab', { name: '上衣' })).toHaveAttribute('aria-selected', 'true');
});

test('右侧滚到末尾和开头，左栏同步定位；搜索后仍能定位到最后一组', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { trigger, dialog, option } = await openEditor(page, apiMock, groups);
  await trigger.click();
  const list = dialog.locator('.options');
  const last = dialog.getByRole('tab', { name: '特色服饰' });
  await waitForMotion(page);
  await list.hover();
  const height = (await dialog.locator('.grid').boundingBox()).height;
  await page.mouse.wheel(0, height);
  await expectGroup(dialog, '特色服饰');
  await expect(last).toBeInViewport({ ratio: 1 });
  await page.mouse.wheel(0, -height);
  await expectGroup(dialog, '上衣');
  await expect(dialog.getByRole('tab', { name: '上衣' })).toBeInViewport({ ratio: 1 });
  await dialog.getByRole('textbox', { name: '搜索分类' }).fill('旗袍');
  await option('特色服饰 / 旗袍').click();
  await trigger.click();
  await expectGroup(dialog, '特色服饰');
  await expect(option('特色服饰 / 旗袍')).toBeInViewport({ ratio: 1 });
  await expectOutline(option('特色服饰 / 旗袍'));
});

for (const [width, height] of [[440, 760], [640, 320]]) {
  test(`${width}×${height} 相距最远的分类往返时连续滚过中间各组，内容不跳切、不淡出`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width, height });
    const { trigger, dialog } = await openEditor(page, apiMock, groups);
    await trigger.click();
    await waitForMotion(page);
    const list = dialog.locator('.options');
    for (const [name, direction] of [['特色服饰', 1], ['上衣', -1]]) {
      const trace = await list.evaluateHandle(element => {
        const viewport = element.querySelector('.uni-scroll-view-scrollbar-hidden');
        const grid = element.querySelector('.grid');
        const samples = [];
        function record() {
          const top = viewport.getBoundingClientRect().top - grid.getBoundingClientRect().top;
          samples.push({ top, scroll: viewport.scrollTop, opacity: getComputedStyle(grid).opacity });
        }
        record();
        viewport.addEventListener('scroll', record);
        return () => {
          viewport.removeEventListener('scroll', record);
          record();
          return { samples, height: viewport.clientHeight, range: viewport.scrollHeight - viewport.clientHeight };
        };
      });
      await openGroup(dialog, name);
      await expectHighlight(dialog, name);
      const { samples, height: visible, range } = await trace.evaluate(stop => stop());
      await trace.dispose();
      expect(range).toBeGreaterThan(visible * 2);
      expect(samples.length).toBeGreaterThan(6);
      expect(samples.at(-1).scroll - samples[0].scroll).toBeCloseTo(direction * range, 0);
      for (const [index, item] of samples.entries()) {
        expect(item.opacity).toBe('1');
        expect(item.top).toBeCloseTo(item.scroll, 0);
        if (!index) continue;
        const step = (item.scroll - samples[index - 1].scroll) * direction;
        expect(step).toBeGreaterThanOrEqual(0);
        expect(step).toBeLessThan(visible / 2);
      }
    }
  });
}

test('减少动态效果时，跨组直接定位至所选分组', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { trigger, dialog } = await openEditor(page, apiMock, groups);
  await trigger.click();
  await expectGroup(dialog, '上衣');
  await dialog.getByRole('tab', { name: '上衣' }).press('End');
  await expectGroup(dialog, '特色服饰');
  await expectHighlight(dialog, '特色服饰');
  await expect(dialog.getByRole('tab', { name: '特色服饰' })).toBeInViewport({ ratio: 1 });
  expect(await dialog.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
});

test('左栏可独立滚动，上下键可切换，窄屏和旋转后当前分类仍可见', async ({ page, apiMock }) => {
  // 高度仅够显示十行，保留真实溢出的左侧列表。
  await page.setViewportSize({ width: 390, height: 624 });
  const { trigger, dialog, option } = await openEditor(page, apiMock, groups);
  await trigger.click();
  const tabs = dialog.getByRole('tablist');
  const first = tabs.getByRole('tab', { name: '上衣' });
  const last = tabs.getByRole('tab', { name: '特色服饰' });
  await waitForMotion(page);
  await expect(first).toBeInViewport({ ratio: 1 });
  const firstBox = await stableBox(first);
  expect(firstBox.height).toBe(spacing.controlMin);
  await first.press('ArrowDown');
  await expectGroup(dialog, '下装');
  await page.keyboard.press('ArrowUp');
  await expectGroup(dialog, '上衣');
  await first.hover();
  await page.mouse.wheel(0, firstBox.height * 3);
  const accessory = tabs.getByRole('tab', { name: '配饰' });
  await expect.poll(async () => Math.abs((await accessory.boundingBox()).y - firstBox.y)).toBeLessThanOrEqual(spacing.hairline);
  await expect(first).toHaveAttribute('aria-selected', 'true');
  await expect(option('上衣')).toBeInViewport({ ratio: 1 });
  await accessory.press('End');
  await expectGroup(dialog, '特色服饰');
  await expect(last).toBeInViewport({ ratio: 1 });
  await stableBox(last);
  await tabs.hover();
  await page.mouse.wheel(0, -firstBox.height * groups.length);
  await expect(first).toBeInViewport({ ratio: 1 });
  await expect(last).not.toBeInViewport();
  await page.keyboard.press('End');
  await expect(last).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 320, height: 640 });
  await expect.poll(async () => (await dialog.boundingBox()).width).toBe(320 - spacing.overlayInline * 2);
  expect((await stableBox(last)).width).toBe(firstBox.width);
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(option('特色服饰')).toBeInViewport({ ratio: 1 });
  await expect(option('特色服饰 / 旗袍')).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 844, height: 390 });
  await expectGroup(dialog, '特色服饰');
  await expect(option('特色服饰 / 旗袍')).toBeInViewport({ ratio: 1 });
});

test('软键盘只改变可视高度，收起后仍能从左栏准确滚到末组', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { trigger, dialog, option } = await openEditor(page, apiMock, groups);
  await trigger.click();
  await waitForMotion(page);
  const right = dialog.locator('.options');
  const full = await stableBox(right);
  const search = dialog.getByRole('textbox', { name: '搜索分类' });
  await search.fill('旗袍');
  // 模拟仅 visualViewport 缩小的手机键盘，布局视口不变。
  const keyboard = height => page.evaluate(value => {
    if (value) Object.defineProperty(window.visualViewport, 'height', { configurable: true, value });
    else delete window.visualViewport.height;
    window.visualViewport.dispatchEvent(new Event('resize'));
  }, height);
  await keyboard(374);
  await expect.poll(async () => (await right.boundingBox()).height).toBeLessThan(full.height / 2);
  await option('清空搜索').click();
  await expectGroup(dialog, '上衣');
  await keyboard(0);
  await expect.poll(async () => (await right.boundingBox()).height).toBeCloseTo(full.height, 0);
  await dialog.getByRole('tab', { name: '上衣' }).press('End');
  await expectGroup(dialog, '特色服饰');
  await expect(dialog.getByRole('tab', { name: '特色服饰' })).toBeInViewport({ ratio: 1 });
  await expect(option('特色服饰 / 旗袍')).toBeInViewport({ ratio: 1 });
});

test('选中多行一级分类后浏览其他分组，位置稳定且保留已选提示', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const data = structuredClone(groups);
  const name = '四季运动训练与户外徒步旅行常用上装';
  Object.assign(data[0], { name, icon: null, preset: false });
  await prepare(page, apiMock, data, {
    'GET /api/wardrobe/items': request => ok(wardrobePage([], request)),
    'GET /api/wardrobe/stats': ok({ totalCount: 0, totalValue: 0, avgPurchasePrice: 0, seasonCount: {}, categoryCount: {} }),
  });
  await page.goto('/#/pages/goods/wardrobe');
  await page.getByRole('button', { name: '筛选', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
  const heading = sheet.getByRole('button', { name, exact: true });
  await waitForMotion(page);
  const initial = await stableBox(heading);
  expect(initial.height).toBeGreaterThan(spacing.controlMin);
  await heading.click();
  await expect(heading).toHaveAttribute('aria-pressed', 'true');
  expect((await stableBox(heading)).height).toBe(initial.height);
  await openGroup(sheet, '鞋子');
  await expect(sheet.getByText('已选', { exact: true })).toBeVisible();
  await expect(sheet.locator('[aria-live="polite"]')).toHaveText(name);
  await expect(heading).toHaveAttribute('aria-pressed', 'true');
  await sheet.getByRole('tab', { name: '鞋子' }).press('End');
  await expectGroup(sheet, '特色服饰');
});

test('440px 屏完整显示大类，末组九款均分三行且选中框贴合图文', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 440, height: 760 });
  const data = structuredClone(groups);
  const end = data.at(-1);
  end.children.push(...Array.from({ length: 7 }, (_, index) => ({
    id: String(950 + index), name: '新款' + index, parentId: end.id, preset: false, children: [],
  })));
  const { trigger, dialog, option } = await openEditor(page, apiMock, data);
  await trigger.click();
  const tab = dialog.getByRole('tab', { name: '特色服饰' });
  await expect(tab).toBeInViewport({ ratio: 1 });
  await openGroup(dialog, '特色服饰');
  const region = await stableBox(dialog.locator('.options'));
  const selected = option('特色服饰 / 旗袍');
  const first = await stableBox(selected);
  const final = await option('特色服饰 / 新款6').boundingBox();
  expect(first.width * 3).toBeCloseTo(region.width, 0);
  expect(final.y - first.y).toBeCloseTo(first.height * 2, 0);
  await expect(selected.locator('.garment')).toHaveCSS('width', '52px');
  await selected.click();
  await trigger.click();
  await expectGroup(dialog, '特色服饰');
  await expectOutline(selected);
  const frame = await stableBox(selected.locator('.selected'));
  expect(frame.height).toBeLessThan(first.height);
  await expect(option('特色服饰 / 新款6')).toBeInViewport({ ratio: 1 });
});

for (const timing of ['立即', '滑动中']) {
  test(`快速切换首尾分组后${timing}反向，左栏与款式列表停在同一组`, async ({ page, apiMock }) => {
    const midway = timing === '滑动中';
    if (midway) await page.clock.install();
    await page.setViewportSize({ width: 390, height: 624 });
    const { trigger, dialog, option } = await openEditor(page, apiMock, groups);
    await trigger.click();
    const first = dialog.getByRole('tab', { name: '上衣' });
    const last = dialog.getByRole('tab', { name: '特色服饰' });
    await waitForMotion(page);
    await expect(last).not.toBeInViewport();
    // 控制动画帧，避免 CI 上跨进程取样和按键期间列表已滚到终点。
    if (midway) await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
    try {
      await first.press('End');
      await expect(last).toHaveAttribute('aria-selected', 'true');
      if (midway) {
        const scroller = dialog.locator('.options .uni-scroll-view-scrollbar-hidden');
        await expect.poll(async () => {
          await page.clock.runFor(16);
          return scroller.evaluate(el => el.scrollTop / el.clientHeight);
        }, { intervals: [0] }).toBeGreaterThan(0.5);
        await expect(option('特色服饰')).not.toBeInViewport();
      }
      await page.keyboard.press('Home');
    } finally {
      if (midway) await page.clock.resume();
    }
    await expectGroup(dialog, '上衣');
    await expectHighlight(dialog, '上衣');
    await waitForMotion(page);
    await expect(first).toBeInViewport({ ratio: 1 });
    await expect(option('上衣')).toBeInViewport({ ratio: 1 });
  });
}

test('每次进入衣橱查询一次分类，筛选、新增、编辑和保存返回复用本页数据', async ({ page, apiMock }) => {
  const entry = { menuId: '1702', path: '/wardrobe', title: '衣橱', icon: 'lucide:shirt' };
  const rows = [];
  let reads = 0;
  await prepare(page, apiMock, groups, {
    'GET /api/menu/preferences': ok({ menus: [{ id: entry.menuId, title: entry.title, children: [] }], hiddenMenuIds: [] }),
    'GET /api/quick-nav/candidates': ok([entry]),
    'GET /api/quick-nav/my': ok([]),
    'GET /api/message/unread-count': ok({ count: 0 }),
    'GET /api/wardrobe/categories': () => ok(++reads === 1 ? [groups[0]] : [groups[1]]),
    'GET /api/wardrobe/items': request => ok(wardrobePage(rows, request)),
    'POST /api/wardrobe/items': request => {
      rows.push({ ...request.postDataJSON(), id: '55', categoryName: '衬衫' });
      return ok(null);
    },
    'GET /api/wardrobe/items/55': () => ok(rows[0]),
  });
  const button = name => page.getByRole('button', { name, exact: true });
  await page.goto('/#/pages/life/index');
  await button('衣橱').click();
  await expect(page.getByText('暂无衣物', { exact: true })).toBeVisible();
  expect(reads).toBe(1);
  await button('筛选').click();
  await button('上衣 / 衬衫').click();
  await button('确定').click();
  await button('新增').click();
  await page.getByRole('textbox', { name: '名称', exact: true }).fill('通勤衬衫');
  await button('衣物分类').click();
  await button('上衣 / 衬衫').click();
  await button('保存').click();
  await button('编辑衣物通勤衬衫').click();
  await expect(button('衣物分类')).toHaveText('衬衫');
  await button('取消').click();
  await expect(button('编辑衣物通勤衬衫')).toBeVisible();
  expect(reads).toBe(1);
  await button('返回').click();
  await button('衣橱').click();
  await expect(button('编辑衣物通勤衬衫')).toBeVisible();
  expect(reads).toBe(2);
  await button('筛选').click();
  await expect(button('下装 / 牛仔裤')).toBeVisible();
});

test('衣橱分类失败可重试，重试未完成时新增共用请求并缓存空结果', async ({ page, apiMock }) => {
  let reads = 0, release;
  const pending = new Promise(resolve => { release = resolve; });
  await prepare(page, apiMock, [], {
    'GET /api/wardrobe/items': request => ok(wardrobePage([], request)),
    'GET /api/wardrobe/categories': async () => {
      if (++reads === 1) return { json: { code: 1, message: '模拟分类读取失败', data: null } };
      await pending;
      return ok([]);
    },
  });
  const button = name => page.getByRole('button', { name, exact: true });
  await page.goto('/#/pages/goods/wardrobe');
  try {
    await expect(page.getByRole('alert')).toContainText('模拟分类读取失败');
    await button('重试').click();
    await expect.poll(() => reads).toBe(2);
    await button('新增').click();
    await expect(page.getByRole('status', { name: '正在加载衣物详情' })).toBeVisible();
  } finally {
    release();
  }
  await expect(button('衣物分类')).toHaveText('无');
  await button('取消').click();
  await expect(page.getByText('暂无衣物', { exact: true })).toBeVisible();
  expect(reads).toBe(2);
});

test('分类数据晚于筛选弹窗到达，仍可按标签定位和跨组搜索', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await prepare(page, apiMock, groups, {
    'GET /api/wardrobe/categories': async () => { await pending; return ok(groups); },
    'GET /api/wardrobe/items': request => ok(wardrobePage([], request)),
    'GET /api/wardrobe/stats': ok({ totalCount: 0, totalValue: 0, avgPurchasePrice: 0, seasonCount: {}, categoryCount: {} }),
  });
  await page.goto('/#/pages/goods/wardrobe');
  const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
  try {
    await page.getByRole('button', { name: '筛选', exact: true }).click();
    await expect(sheet).toBeVisible();
  } finally {
    release();
  }
  const outerwear = sheet.getByRole('tab', { name: '外套' });
  const option = name => sheet.getByRole('button', { name, exact: true });
  await expect(outerwear).toBeVisible();
  await waitForMotion(page);
  const top = (await stableBox(sheet.locator('.options'))).y;
  await outerwear.click();
  await expectGroup(sheet, '外套');
  await expect.poll(async () => (await option('外套').boundingBox()).y).toBeCloseTo(top, 0);
  await expect(sheet.getByText('全部分类', { exact: true })).toBeVisible();
  await sheet.locator('.options').hover();
  await page.mouse.wheel(0, spacing.controlMin + tileHeight + spacing.inline);
  await expectGroup(sheet, '连身装');
  await sheet.getByRole('textbox', { name: '搜索分类' }).fill('衬衫');
  await expect(option('上衣 / 衬衫')).toBeInViewport({ ratio: 1 });
  await option('清空搜索').click();
  await expect(sheet.getByRole('tab', { name: '上衣', selected: true })).toBeInViewport({ ratio: 1 });
  await expect(option('上衣')).toBeInViewport({ ratio: 1 });
});

test('运动装预设使用简写或空图标时仍展示不同款式，选中后回显同一张图', async ({ page, apiMock }) => {
  const names = ['健身服', '瑜伽服', '跑步服', '运动套装'];
  const children = names.map((name, index) => ({
    id: String(801 + index), name, parentId: '8', preset: true, icon: index === 1 ? null : 'sport', children: [],
  }));
  const { trigger, option } = await openEditor(page, apiMock, [
    { id: '8', name: '运动装', parentId: null, preset: true, icon: 'sport', children },
  ]);
  await trigger.click();
  const previews = await Promise.all(names.map(async name => {
    const image = option('运动装 / ' + name).locator('.garment img');
    await expect.poll(() => image.evaluate(node => node.naturalWidth)).toBeGreaterThan(0);
    return image.getAttribute('src');
  }));
  expect(new Set(previews).size).toBe(names.length);
  await expect(option('运动装').locator('.parent-preview img')).toHaveAttribute('src', previews[3]);
  await option('运动装 / 跑步服').click();
  await expect(trigger).toHaveText('跑步服');
  await expect(trigger.locator('.category-preview img')).toHaveAttribute('src', previews[2]);
});

test('衣物款式图区分共用图标的预设，保留个人和已改图标的分类', async ({ page, apiMock }) => {
  const categories = structuredClone(groups);
  categories[0].children.push({ id: '700', name: 'Polo衫', preset: true, icon: 'lucide-lab:tie', parentId: '1', children: [] });
  const personal = categories.find(row => row.name === '通勤');
  personal.children.push({ id: '701', name: '薄针织衫', preset: false, icon: 'lucide-lab:sweater', parentId: personal.id, children: [] });
  const { trigger, dialog, option } = await openEditor(page, apiMock, categories);
  await trigger.click();
  const previews = await Promise.all(['薄针织衫', '套头毛衣'].map(async name => {
    const image = option('上衣 / ' + name).locator('.garment img');
    await expect.poll(() => image.evaluate(node => node.naturalWidth)).toBeGreaterThan(0);
    return image.getAttribute('src');
  }));
  expect(previews[0]).not.toBe(previews[1]);
  for (const path of ['上衣 / Polo衫', '通勤 / 衬衫', '通勤 / 薄针织衫']) {
    if (path === '通勤 / 衬衫') await openGroup(dialog, '通勤');
    await expect(option(path).locator('.category-icon')).toBeVisible();
    await expect(option(path).locator('.garment')).toHaveCount(0);
  }
});

for (const flat of [false, true]) {
  test(`320px 无图标的长${flat ? '一级' : '子'}分类名完整显示在选中框内`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const name = '秋冬户外长距离跑步训练服';
    const path = flat ? name : '通勤 / ' + name;
    const item = { id: '11', name, parentId: flat ? null : '1', preset: false, icon: null, children: [] };
    const categories = flat ? [item] : [{ id: '1', name: '通勤', parentId: null, preset: false, icon: null, children: [item] }];
    const { trigger, option } = await openEditor(page, apiMock, categories);
    await trigger.click();
    const row = option(path);
    await waitForMotion(page);
    const before = await stableBox(row);
    await expect(row.locator('.category-art, .garment')).toHaveCount(0);
    await row.click();
    await expect(trigger).toHaveText(name);
    await trigger.click();
    await expect(row).toHaveAttribute('aria-pressed', 'true');
    await waitForMotion(page);
    expect((await stableBox(row)).height).toBe(before.height);
    const text = row.locator('.option-name');
    await expectOutline(row);
    await expect(text).toHaveText(name);
    await expect(text).toBeInViewport({ ratio: 1 });
    const label = await text.boundingBox();
    expect(label.x).toBeGreaterThan(before.x);
    expect(label.x + label.width).toBeLessThan(before.x + before.width);
  });
}

test('新增衣物时分类框跟随所选包袋和双肩包显示对应图案', async ({ page, apiMock }) => {
  const { trigger, dialog, option } = await openEditor(page, apiMock, groups);
  await trigger.click();
  await openGroup(dialog, '包袋');
  const bag = await option('包袋').locator('.parent-preview img').getAttribute('src');
  await option('包袋').click();
  await expect(trigger).toHaveText('包袋');
  const image = trigger.locator('.category-preview img');
  await expect(image).toBeVisible();
  await expect(image).toHaveAttribute('src', bag);
  await trigger.click();
  const backpack = option('包袋 / 双肩包');
  const src = await backpack.locator('.garment img').getAttribute('src');
  expect(src).not.toBe(bag);
  await backpack.click();
  await expect(trigger).toHaveText('双肩包');
  await expect(image).toHaveAttribute('src', src);
});

test('编辑衣物定位已有分类、选择同名子类与父类、清空后显示「无」', async ({ page, apiMock }) => {
  const { trigger, dialog, option, writes } = await openEditor(page, apiMock, groups, true);
  await expect(trigger).toHaveText('衬衫');
  await expect(trigger.locator('.category-visual .category-icon-image')).toBeVisible();
  await trigger.click();
  await expect(option('通勤 / 衬衫')).toBeInViewport({ ratio: 1 });
  await expect(option('通勤 / 衬衫')).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('textbox', { name: '搜索分类' }).fill('衬衫');
  await expect(option('通勤 / 衬衫')).toBeVisible();
  await option('上衣 / 衬衫').click();
  await expect(trigger).toHaveText('衬衫');
  await expect(trigger.locator('.category-preview')).toBeVisible();
  await trigger.click();
  await expect(option('上衣 / 衬衫')).toHaveAttribute('aria-pressed', 'true');
  await expect(option('通勤 / 衬衫')).toHaveAttribute('aria-pressed', 'false');
  await openGroup(dialog, '外套');
  await option('外套').click();
  await expect(trigger).toHaveText('外套');
  await trigger.click();
  await option('外套').click();
  await expect(trigger).toHaveText('无');
  await expect(trigger.locator('.category-visual')).toHaveCount(0);
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('模拟保存失败');
  expect(writes[0]).toEqual({ categoryId: null });
});

test('只有一级分类时并排点选，取消搜索不改表单', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 360, height: 720 });
  const { trigger, dialog, option } = await openEditor(page, apiMock, groups.map(row => ({ ...row, children: [] })));
  await trigger.click();
  await waitForMotion(page);
  await expect(dialog.getByRole('tablist')).toHaveCount(0);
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

test('无衣物分类时显示「无」且不显示搜索', async ({ page, apiMock }) => {
  const { trigger, dialog, option } = await openEditor(page, apiMock, []);
  await trigger.click();
  await expect(dialog.getByText('暂无分类')).toBeVisible();
  await expect(dialog.getByRole('textbox')).toHaveCount(0);
  await expect(option('未分类')).toHaveCount(0);
  await option('关闭').click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toHaveText('无');
});

test('衣橱远端分类释放后回滑恢复原衣物与滚动位置', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const categories = groups[0].children.slice(0, 5);
  const rows = Array.from({ length: 150 }, (_, i) => ({
    id: String(i + 1), name: '模拟衣物' + i, categoryId: categories[i % 5].id, purchasePrice: 10, season: ['夏'],
  }));
  const queries = [];
  await prepare(page, apiMock, groups, {
    'GET /api/wardrobe/items': request => {
      queries.push(new URL(request.url()).searchParams.get('categoryId'));
      return ok(wardrobePage(rows, request));
    },
  });
  await page.goto('/#/pages/goods/wardrobe');
  const titles = page.locator('.wardrobe-page-active .item-title');
  const scrolls = page.locator('.wardrobe-pager .category-pager-scroll');
  const tabs = page.getByRole('group', { name: '衣物类型筛选' });
  await expect(titles.first()).toHaveText('模拟衣物0');
  await expect(scrolls).toHaveCount(2);
  await tabs.getByRole('button', { name: categories[0].name, exact: true }).click();
  await expect(page.locator('.wardrobe-page-active .metric-number').last()).toHaveText('30');
  await expect(titles.first()).toBeInViewport({ ratio: 1 });
  await stableBox(titles.first());
  await page.mouse.move(190, 490);
  await page.mouse.wheel(0, 10000);
  await expect(titles.last()).toHaveText('模拟衣物145');
  await expect(titles.last()).toBeInViewport();
  await expect(page.locator('.wardrobe-page-active .summary')).not.toBeInViewport();
  await expect(tabs).toBeInViewport();
  const y = (await stableBox(titles.last())).y;
  await tabs.getByRole('button', { name: categories[4].name, exact: true }).click();
  await expect(titles.first()).toHaveText('模拟衣物4');
  await expect(page.locator('.wardrobe-page-active .summary')).toBeInViewport({ ratio: 1 });
  await expect(scrolls).toHaveCount(2);
  await expect(page.getByText('模拟衣物145', { exact: true })).toHaveCount(0);
  await tabs.getByRole('button', { name: categories[0].name, exact: true }).click();
  await expect(scrolls).toHaveCount(3);
  await expect(titles.last()).toHaveText('模拟衣物145');
  await expect(titles.last()).toBeInViewport();
  expect((await stableBox(titles.last())).y).toBeCloseTo(y, 0);
  expect(queries).toEqual([null, categories[0].id, categories[4].id]);
});

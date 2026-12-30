const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');
const { stableBox } = require('./support/geometry');
const { deviceStatistics } = require('./support/device-statistics');
const spacing = require('../../src/styles/spacing.json');
const palette = require('../../src/theme.json');

const ok = data => ({ json: { code: 0, message: null, data } });

async function openDevices(page, apiMock, items) {
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'device-bottom-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
    'GET /api/device/query': ok({ items, total: items.length }),
    'GET /api/device/statistics': ok(deviceStatistics(items)),
    'GET /api/userDictType/getByDictType': ok({ dictDetailList: [{ id: '1', dictLabel: '手机' }, { id: '2', dictLabel: '电脑' }] }),
    'GET /api/sysDictType/getByDictType': ok({ dictDetailList: [{ value: '1', label: '使用中' }] }),
  });
  await page.goto('/#/pages/goods/devices');
  const active = page.locator('.device-page-active');
  const cards = active.locator('.goods-card');
  await expect(cards.locator('.goods-title')).toHaveText(items.map(item => item.name));
  return { active, cards };
}

test('设备置顶图标在卡片右上角，喜爱度与价格同行靠右，窄屏长金额不遮挡红心', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 440, height: 956 });
  const items = [
    { name: '已固定平板', rating: 3, purchasePrice: null, isPinned: 1 },
    { name: '模拟平板', rating: 5, purchasePrice: 5099 },
    { name: '未评分平板', rating: 0, purchasePrice: 5099 },
    { name: '长金额设备', rating: 5, purchasePrice: 99999999.99 },
  ].map((item, index) => ({
    ...item, id: String(index + 1), type: '1', status: '1', spec: '256G', purchaseDate: '2026-10-01',
  }));
  const { active, cards } = await openDevices(page, apiMock, items);
  const pinned = cards.first();
  const rated = cards.nth(1);
  const unrated = cards.nth(2);
  const hearts = rated.getByRole('img', { name: '喜爱度 5 颗红心', exact: true });
  await expect(hearts.locator('.category-icon')).toHaveCount(5);
  await expect(unrated.locator('.rating-hearts')).toHaveCount(0);
  const pin = pinned.getByRole('img', { name: '已固定到首页' });
  await expect(pin).toBeVisible();
  const source = await pin.locator('.category-icon-image img').getAttribute('src');
  expect(Buffer.from(source.split(',')[1], 'base64').toString()).toContain(`fill="${palette.light.pinnedIconColor}"`);
  await expect(pinned.locator('.goods-price')).toHaveText('¥ —');
  await expect(pinned.getByRole('img', { name: '喜爱度 3 颗红心' })).toBeVisible();
  for (const width of [440, 390, 320]) {
    await page.setViewportSize({ width, height: 956 });
    const metrics = active.locator('.metrics .metric-card');
    const [amount, count, daily] = await Promise.all([0, 1, 2].map(index => stableBox(metrics.nth(index))));
    expect(count.y).toBeCloseTo(daily.y, 0);
    expect(count.x + count.width).toBeLessThanOrEqual(daily.x + 1);
    expect(amount.y + amount.height).toBeLessThanOrEqual(count.y + 1);
    expect(amount.x).toBeCloseTo(count.x, 0);
    expect(amount.x + amount.width).toBeCloseTo(daily.x + daily.width, 0);
    await expect(metrics.nth(1).locator('.metric-label')).toHaveText('数量');
    for (const metric of [amount, count, daily]) expect(metric.width).toBeGreaterThanOrEqual(spacing.controlMin);
    const [pinnedBox, pinBox] = await Promise.all([stableBox(pinned), stableBox(pin)]);
    expect(pinBox.y - pinnedBox.y).toBeCloseTo(spacing.card, 0);
    expect(pinnedBox.x + pinnedBox.width - pinBox.x - pinBox.width).toBeCloseTo(spacing.card, 0);
    const card = await stableBox(rated);
    const price = await rated.locator('.goods-price').boundingBox();
    const rating = await hearts.boundingBox();
    expect(rating.y + rating.height / 2).toBeCloseTo(price.y + price.height / 2, 0);
    expect(rating.x).toBeGreaterThanOrEqual(price.x + price.width);
    expect(rating.x + rating.width).toBeCloseTo(card.x + card.width - spacing.card, 0);
    expect(card.height).toBeCloseTo((await unrated.boundingBox()).height, 0);
    await rated.screenshot({ path: info.outputPath('price-rating-' + width + '.png') });
  }
  const expensive = cards.nth(3);
  await expect(expensive.locator('.goods-price')).toHaveText('¥ 99999999.99');
  const price = await expensive.locator('.goods-price').boundingBox();
  const rating = await expensive.getByRole('img', { name: '喜爱度 5 颗红心' }).boundingBox();
  const card = await expensive.boundingBox();
  expect(rating.y).toBeGreaterThanOrEqual(price.y + price.height);
  expect(rating.x + rating.width).toBeCloseTo(card.x + card.width - spacing.card, 0);
});

test('设备瀑布流按卡片实高填入最短列，窗口变化后保持图片等高、间距一致', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 440, height: 956 });
  const items = [
    { name: '平板电脑', rating: 5, spec: '256G', purchasePlace: '自营店', remark: '随身使用' },
    { name: '无线鼠标' },
    { name: '机械键盘', spec: '白色', purchasePlace: '旗舰店' },
    { name: '蓝牙耳机', purchasePlace: '线上商城' },
    { name: '便携显示器', spec: '高清屏' },
    { name: '可以在窄屏上换行显示完整名称的模拟笔记本电脑', purchasePlace: '模拟购买渠道名称较长的线下体验中心' },
    { name: '备用手机' },
  ].map((item, index) => ({
    ...item, id: String(index + 1), type: '1', status: '1', purchasePrice: 200, purchaseDate: '2026-10-01',
  }));
  const { cards } = await openDevices(page, apiMock, items);
  // 同为双列的 440 → 390 也必须重新定位，不能只在列数变化时重算。
  for (const [width, columns] of [[440, 2], [390, 2], [820, 3], [1440, 4], [350, 2]]) {
    await page.setViewportSize({ width, height: 956 });
    const first = await stableBox(cards.first());
    const contentWidth = Math.min(width, spacing.contentMax) - 2 * spacing.page;
    expect(first.width).toBeCloseTo((contentWidth - (columns - 1) * spacing.section) / columns, 0);
    const boxes = await cards.evaluateAll(nodes => nodes.map(node => {
      const { left, top, bottom, height } = node.getBoundingClientRect();
      const media = node.querySelector('.goods-media').getBoundingClientRect();
      const title = node.querySelector('.goods-heading').getBoundingClientRect();
      const price = node.querySelector('.goods-price').getBoundingClientRect();
      return { left, top, bottom, height, imageHeight: media.height, priceGap: price.top - title.bottom };
    }));
    expect(boxes[0].height).toBeGreaterThan(boxes[1].height);
    expect(boxes[1].priceGap).toBeCloseTo(spacing.inline, 0);
    expect(boxes[columns].left).toBeCloseTo(boxes[1].left, 0);
    const bottoms = Array(columns).fill(first.y - spacing.section);
    for (const box of boxes) {
      const column = bottoms.indexOf(Math.min(...bottoms));
      expect(box.imageHeight).toBe(150);
      expect(box.left).toBeCloseTo(first.x + column * (first.width + spacing.section), 0);
      expect(box.top - bottoms[column]).toBeCloseTo(spacing.section, 0);
      bottoms[column] = box.bottom;
    }
    await page.screenshot({ path: info.outputPath('waterfall-' + width + '.png') });
  }
  // 奇数张卡片也可能排到最右列，不能再按记录数推断按钮下方是否有空位。
  await page.locator('.device-pager').hover();
  await page.mouse.wheel(0, 10000);
  const add = page.getByRole('button', { name: '新增设备', exact: true });
  await expect.poll(async () => {
    const button = await add.boundingBox();
    const bottom = await cards.evaluateAll((nodes, x) => Math.max(...nodes.map(node => node.getBoundingClientRect())
      .filter(rect => rect.right > x).map(rect => rect.bottom)), button.x);
    return button.y - bottom;
  }).toBeCloseTo(spacing.detail, 0);
});

for (const [width, columns] of [[390, 2], [820, 3], [1440, 4]]) {
  for (const theme of ['light', 'dark']) {
    test(`设备列表滚到底保留必要的按钮避让 ${width} ${theme}`, async ({ page, apiMock }, info) => {
      await page.setViewportSize({ width, height: 840 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });

      const fullCount = columns * 4;
      const items = Array.from({ length: fullCount + 1 }, (_, index) => ({
        id: String(index + 1),
        type: index < fullCount ? '1' : '2',
        name: '模拟设备 ' + (index + 1),
        purchasePrice: 100,
        purchaseDate: '2026-10-01',
        status: '1',
      }));
      const { active, cards } = await openDevices(page, apiMock, items);
      const secondary = palette.light.secondaryTextColor.match(/[\da-f]{2}/gi).map(pair => parseInt(pair, 16));
      await expect(cards.first().getByText(/^日均 ¥/)).toHaveCSS('color', `rgb(${secondary.join(', ')})`);
      const add = page.getByRole('button', { name: '新增设备', exact: true });
      const pager = page.locator('.device-pager');

      async function scrollToEnd(count) {
        await expect(cards).toHaveCount(count);
        const bounds = await pager.boundingBox();
        await expect.poll(async () => Math.abs((await active.boundingBox()).x - bounds.x)).toBeLessThan(1);
        await page.mouse.move(bounds.x + 40, bounds.y + bounds.height / 2);
        await page.mouse.wheel(0, 10000);
      }
      async function gapToBottom() {
        const [viewport, card] = await Promise.all([pager.boundingBox(), cards.last().boundingBox()]);
        return viewport.y + viewport.height - card.y - card.height;
      }

      await waitForMotion(page);
      await scrollToEnd(items.length);
      await expect.poll(async () => Math.abs(await gapToBottom() - spacing.page)).toBeLessThan(1);
      const [lastCard, button] = await Promise.all([cards.last().boundingBox(), add.boundingBox()]);
      expect(lastCard.x + lastCard.width).toBeLessThan(button.x);
      await page.screenshot({ path: info.outputPath('last-row-with-space.png') });

      await page.getByRole('button', { name: '手机', exact: true }).click();
      await scrollToEnd(fullCount);
      const clearance = async () => {
        const [card, button] = await Promise.all([cards.last().boundingBox(), add.boundingBox()]);
        return button.y - card.y - card.height;
      };
      await expect.poll(async () => Math.abs(await clearance() - spacing.detail)).toBeLessThan(1);
      await page.screenshot({ path: info.outputPath('last-row-full.png') });
      await add.click();
      await expect(page.getByRole('region', { name: '新增', exact: true })).toBeVisible();
    });
  }
}

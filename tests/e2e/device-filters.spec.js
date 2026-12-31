const { test, expect } = require('./support/test');
const { deviceStatistics, filterDevices } = require('./support/device-statistics');
const { stableBox } = require('./support/geometry');
const { waitForMotion } = require('./support/motion');
const spacing = require('../../src/styles/spacing.json');

const ok = data => ({ json: { code: 0, message: null, data } });
const rows = [
  ['随身手机', '81', '2026-10-20', 100.25],
  ['备用手机', '81', '2026-10-10', 0],
  ['工作电脑，包含很长的模拟配置名称', '82', '2026-10-15', 100.26],
  ['旧手机', '81', '2026-10-09', 90],
  ['平板电脑', '82', '2026-10-21', 80],
  ['未记录购买信息', '82', null, null],
].map(([name, type, purchaseDate, purchasePrice], i) => ({
  id: String(i + 1), name, type, purchaseDate, purchasePrice, status: '1', spec: '模拟配置',
}));

async function prepare(page, apiMock, items = rows) {
  const lists = [], stats = [];
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'device-filter-fixture'));
  apiMock({
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: [] }),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/userDictType/getByDictType': ok({ dictDetailList: [{ id: '81', dictLabel: '手机' }, { id: '82', dictLabel: '电脑' }] }),
    'GET /api/sysDictType/getByDictType': ok({ dictDetailList: [{ value: '1', label: '使用中' }] }),
    'GET /api/device/query': request => {
      const params = Object.fromEntries(new URL(request.url()).searchParams);
      lists.push(params);
      const matching = filterDevices(items, params);
      if (params.sort === 'PRICE_ASC') {
        matching.sort((a, b) => (a.purchasePrice ?? Infinity) - (b.purchasePrice ?? Infinity));
      }
      const start = (Number(params.page) - 1) * Number(params.pageSize);
      return ok({ items: matching.slice(start, start + Number(params.pageSize)), total: matching.length });
    },
    'GET /api/device/statistics': request => {
      const params = Object.fromEntries(new URL(request.url()).searchParams);
      stats.push(params);
      return ok(deviceStatistics(items, params.keyword, params));
    },
  });
  await page.goto('/#/pages/goods/devices');
  const active = page.locator('.device-page-active');
  await expect(active.getByText(items[0].name, { exact: true })).toBeVisible();
  const trigger = page.getByRole('button', { name: '筛选设备', exact: true });
  const sheet = page.getByRole('dialog', { name: '筛选', exact: true });
  const min = sheet.locator('[aria-label="最低价（元）"] input');
  const max = sheet.locator('[aria-label="最高价（元）"] input');
  const apply = sheet.getByRole('button', { name: '确定', exact: true });
  return { lists, stats, active, trigger, sheet, min, max, apply };
}

for (const colorScheme of ['light', 'dark']) {
  test(`设备状态单选跨页筛选，切换分类保留选中，再点取消 ${colorScheme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width: 390, height: 840 });
    await page.emulateMedia({ colorScheme });
    const items = Array.from({ length: 31 }, (_, i) => ({
      ...rows[0], id: String(i + 1), name: '模拟设备 ' + (i + 1),
    }));
    items.push({ ...rows[2], id: '32', name: '闲置电脑', status: '4' });
    const { lists, stats, active } = await prepare(page, apiMock, items);
    const group = active.getByRole('group', { name: '设备状态筛选' });
    const idle = group.getByRole('button', { name: '吃灰中 1', exact: true });
    const using = group.getByRole('button', { name: '使用中 31', exact: true });
    const list = active.locator('.device-waterfall');
    await expect(group.getByRole('button')).toHaveCount(4);
    await expect(list).toHaveAttribute('data-loaded-count', '30');
    await waitForMotion(page);
    const box = await stableBox(idle);
    expect(box.height).toBeGreaterThanOrEqual(spacing.controlMin);
    expect(box.width).toBeGreaterThanOrEqual(spacing.controlMin);
    await idle.click();
    await expect(idle).toHaveAttribute('aria-pressed', 'true');
    await expect(active.locator('.goods-title')).toHaveText('闲置电脑');
    expect(lists.at(-1)).toMatchObject({ status: '4', page: '1' });
    await waitForMotion(page);
    await page.screenshot({ path: info.outputPath('status-selected.png') });
    await group.getByRole('button', { name: '已损坏 0' }).click();
    await expect(active.getByText('暂无记录')).toBeVisible();
    await expect(idle).toHaveAttribute('aria-pressed', 'false');
    await using.click();
    await expect(list).toHaveAttribute('data-loaded-count', '30');
    await waitForMotion(page);
    await page.locator('.category-pager-scroll:has(.device-page-active)').hover();
    await page.mouse.wheel(0, 60000);
    await expect(list).toHaveAttribute('data-loaded-count', '31');
    expect(lists.at(-1)).toMatchObject({ status: '1', page: '2' });
    await page.getByRole('button', { name: '电脑', exact: true }).click();
    await expect(active.getByText('暂无记录')).toBeVisible();
    const selected = group.getByRole('button', { name: '使用中 0', pressed: true });
    await selected.click();
    await expect(active.locator('.goods-title')).toHaveText('闲置电脑');
    await expect(group.getByRole('button', { pressed: true })).toHaveCount(0);
    expect(lists.at(-1)).toMatchObject({ type: '82', page: '1' });
    expect(lists.at(-1)).not.toHaveProperty('status');
    expect(stats).toHaveLength(1);
  });
}

test('设备排序在关闭按钮下一行靠右，确认后生效，统计不传排序，重置恢复默认顺序', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 416, height: 900 });
  const { lists, stats, active, trigger, sheet, apply } = await prepare(page, apiMock);
  const first = active.locator('.goods-title').first();
  await trigger.click();
  const sort = sheet.getByRole('group', { name: '设备排序', exact: true });
  const rating = sort.getByRole('button', { name: '按喜爱度排序', exact: true });
  const price = sort.getByRole('button', { name: '按价格排序', exact: true });
  const close = sheet.getByRole('button', { name: '关闭筛选', exact: true });
  const startDate = sheet.getByText('购买开始日期', { exact: true });
  await expect(price).toBeVisible();
  await waitForMotion(page);
  const [ratingBox, priceBox, closeBox, dateBox] = await Promise.all([
    stableBox(rating), stableBox(price), stableBox(close), stableBox(startDate),
  ]);
  for (const box of [ratingBox, priceBox]) {
    expect(box.width).toBeGreaterThanOrEqual(spacing.controlMin);
    expect(box.height).toBeGreaterThanOrEqual(spacing.controlMin);
    expect(box.y).toBeGreaterThanOrEqual(closeBox.y + closeBox.height);
    expect(box.y + box.height).toBeLessThanOrEqual(dateBox.y);
  }
  expect(ratingBox.y).toBeCloseTo(priceBox.y, 0);
  expect(priceBox.x + priceBox.width).toBeCloseTo(closeBox.x + closeBox.width, 0);
  await sheet.screenshot({ path: info.outputPath('sort-row.png') });
  await rating.click();
  await expect(rating).toHaveAccessibleDescription(/从高到低/);
  await price.click();
  await expect(rating).toHaveAttribute('aria-pressed', 'false');
  await price.click();
  await expect(price).toHaveAccessibleDescription(/从低到高/);
  expect(lists).toHaveLength(1);
  await apply.click();
  await expect(first).toHaveText('备用手机');
  expect(lists.at(-1)).toMatchObject({ page: '1', sort: 'PRICE_ASC' });
  expect(stats.at(-1)).not.toHaveProperty('sort');
  await trigger.click();
  await expect(price).toHaveAttribute('aria-pressed', 'true');
  await sheet.getByRole('button', { name: '重置' }).click();
  await apply.click();
  await expect(first).toHaveText('随身手机');
  expect(lists.at(-1)).not.toHaveProperty('sort');
});

for (const width of [390, 820, 1440]) for (const colorScheme of ['light', 'dark']) {
  test(`设备按购买日期和价格筛选、分类与重置 ${width} ${colorScheme}`, async ({ page, apiMock }, info) => {
    await page.clock.setFixedTime(new Date('2026-10-15T12:00:00+08:00'));
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    const { lists, stats, active, trigger, sheet, min, max, apply } = await prepare(page, apiMock);
    const cards = active.locator('.goods-card');
    await expect(active.locator('.metrics')).toContainText('370.51');
    await expect(cards.last().locator('.goods-price')).toHaveText('¥ —');
    await expect(cards.last()).toContainText('日均 ¥ —');
    await expect(cards.nth(1).locator('.goods-price')).toHaveText('¥ 0');
    await expect(cards.nth(1)).toContainText('日均 ¥ 0.00');
    await waitForMotion(page);
    await page.screenshot({ path: info.outputPath('list.png') });
    await trigger.click();
    await sheet.getByRole('button', { name: '购买开始日期' }).click();
    await page.getByRole('button', { name: '2026-10-10' }).click();
    await sheet.getByRole('button', { name: '购买结束日期' }).click();
    await expect(page.getByRole('button', { name: '2026-10-09' })).toHaveAttribute('disabled', 'true');
    await page.getByRole('button', { name: '2026-10-20' }).click();
    await min.fill('1.123');
    await expect(sheet.getByRole('alert')).toContainText('2位小数');
    await min.fill('101');
    await max.fill('100.25');
    await expect(sheet.getByRole('alert')).toHaveText('最低价不能高于最高价');
    await expect(apply).toBeDisabled();
    await min.fill('0');
    await expect(apply).toBeEnabled();
    await waitForMotion(page);
    await page.screenshot({ path: info.outputPath('filters.png') });
    expect(lists).toHaveLength(1);
    await apply.click();
    await expect(trigger).toHaveAccessibleDescription('已启用筛选');
    await expect(cards).toHaveCount(2);
    await expect(active.locator('.metrics')).toContainText('100.25');
    await expect(active.locator('.status-summary')).toContainText('使用中 2');
    const range = { startDate: '2026-10-10', endDate: '2026-10-20', minPrice: '0', maxPrice: '100.25' };
    expect(lists.at(-1)).toMatchObject({ page: '1', ...range });
    expect(stats.at(-1)).toMatchObject(range);
    await waitForMotion(page);
    await page.screenshot({ path: info.outputPath('filtered.png') });
    await page.getByRole('button', { name: '电脑', exact: true }).click();
    await expect(active.getByText('暂无记录')).toBeVisible();
    await expect(active.locator('.status-summary')).toContainText('使用中 0');
    await trigger.click();
    await sheet.getByRole('button', { name: '重置' }).click();
    await sheet.getByRole('button', { name: '关闭筛选' }).click();
    await expect(sheet).toBeHidden();
    await trigger.click();
    await expect(max).toHaveValue('100.25');
    await sheet.getByRole('button', { name: '重置' }).click();
    await apply.click();
    await expect(active.getByText('平板电脑')).toBeVisible();
    await expect(trigger).not.toHaveAttribute('aria-description', '已启用筛选');
    expect(lists.at(-1).type).toBe('82');
    for (const key of Object.keys(range)) {
      expect(lists.at(-1)).not.toHaveProperty(key);
      expect(stats.at(-1)).not.toHaveProperty(key);
    }
  });
}

test('设备单边价格筛选在翻页、搜索后保持，统计覆盖所有匹配页', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 840 });
  const items = Array.from({ length: 35 }, (_, i) => ({
    ...rows[0], id: String(i + 1), name: '模拟设备 ' + (i + 1), purchasePrice: i,
  }));
  const { lists, stats, active, trigger, min, apply } = await prepare(page, apiMock, items);
  const cards = active.locator('.goods-card');
  await trigger.click();
  await min.fill('4');
  await apply.click();
  await expect(active.locator('.status-summary')).toContainText('使用中 31');
  await expect(active.locator('.device-waterfall')).toHaveAttribute('data-loaded-count', '30');
  await expect(cards.first()).toContainText('模拟设备 5');
  await waitForMotion(page);
  await page.locator('.category-pager-scroll:has(.device-page-active)').hover();
  await page.mouse.wheel(0, 60000);
  await expect(active.locator('.device-waterfall')).toHaveAttribute('data-loaded-count', '31');
  await expect(active.getByText('模拟设备 35', { exact: true })).toBeVisible();
  expect(lists.map(q => q.page)).toEqual(['1', '1', '2']);
  expect(lists.at(-1).minPrice).toBe('4');
  await page.getByRole('button', { name: '展开搜索' }).click();
  await page.getByRole('searchbox', { name: '搜索设备' }).fill('设备 35');
  await expect(cards).toHaveCount(1);
  await expect(active.locator('.metrics')).toContainText('34.00');
  expect(lists.at(-1)).toMatchObject({ page: '1', minPrice: '4', keyword: '设备 35' });
  expect(stats.at(-1)).toMatchObject({ minPrice: '4', keyword: '设备 35' });
  for (const params of [lists.at(-1), stats.at(-1)]) {
    for (const field of ['startDate', 'endDate', 'maxPrice']) expect(params).not.toHaveProperty(field);
  }
});

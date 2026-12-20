const { wardrobePage } = require('./support/wardrobe-page');
const { test, expect } = require('./support/test');
const { expectCalendarWithoutTitle } = require('./calendar');
const { stableBox } = require('./support/geometry');
const { waitForMotion } = require('./support/motion');

const ok = data => ({ json: { code: 0, message: null, data } });
const wardrobeSession = {
  'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
  'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
  'GET /api/auth/secondary-lock/menus': ok([]),
};

async function clearPurchaseDate(page, calendar) {
  await expectCalendarWithoutTitle(calendar);
  await waitForMotion(page);
  const today = calendar.getByRole('button', { name: '今天', exact: true });
  const clear = calendar.getByRole('button', { name: '清除', exact: true });
  const [todayBox, clearBox] = await Promise.all([stableBox(today), stableBox(clear)]);
  expect(clearBox.y).toBeCloseTo(todayBox.y, 0);
  expect(todayBox.x + todayBox.width).toBeLessThanOrEqual(clearBox.x);
  await clear.click();
  await expect(calendar).toHaveCount(0);
}

test('购买日期日历切换年月、选日和重新打开都没有标题头，今天和清除同行', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-10-25T12:00:00+08:00'));
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'wardrobe-fixture'));
  apiMock({ ...wardrobeSession, 'GET /api/wardrobe/categories': ok([]) });
  await page.goto('/#/pages/goods/wardrobe-edit');
  const date = page.getByRole('button', { name: '购买日期', exact: true });
  const calendar = page.getByRole('dialog', { name: '购买日期日历', exact: true });
  const button = name => calendar.getByRole('button', { name, exact: true });
  await date.click();
  for (const name of ['选择年份', '2024年', '2月', '2024-02-29']) {
    await expect(button(name)).toBeVisible();
    await expectCalendarWithoutTitle(calendar);
    await expect(calendar.getByText('购买日期', { exact: true })).toHaveCount(0);
    await button(name).click();
  }
  await expect(calendar).toHaveCount(0);
  await expect(date).toHaveText('2024-02-29');
  await date.click();
  await clearPurchaseDate(page, calendar);
  await expect(date).toHaveText('请选择日期');
});

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`编辑衣物的日历无标题，回显和清除购买日期 ${width} ${theme}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'wardrobe-fixture'));
    const item = { id: '21', name: '模拟运动鞋', purchaseDate: '2026-10-01', season: ['秋'], status: '1' };
    let saved;
    apiMock({
      ...wardrobeSession,
      'GET /api/wardrobe/categories': ok([]),
      'GET /api/wardrobe/items/21': ok(item),
      'PUT /api/wardrobe/items/21': request => {
        saved = request.postDataJSON();
        return { json: { code: 1, message: '模拟保存失败', data: null } };
      },
    });
    await page.goto('/#/pages/goods/wardrobe-edit?id=21');
    const date = page.getByRole('button', { name: '购买日期', exact: true });
    await expect(date).toHaveText(item.purchaseDate);
    await date.click();
    const calendar = page.getByRole('dialog', { name: '购买日期日历', exact: true });
    await expect(calendar.getByRole('button', { name: item.purchaseDate, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await clearPurchaseDate(page, calendar);
    await expect(date).toHaveText('请选择日期');
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('模拟保存失败');
    expect(saved).toEqual({ purchaseDate: null });
    await expect(date).toHaveText('请选择日期');
  });

  test(`衣橱连续新增两件衣物可分别选择购买日期 ${width} ${theme}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'wardrobe-fixture'));
    const rows = [];
    apiMock({
      ...wardrobeSession,
      'GET /api/wardrobe/categories': ok([{ id: '10', name: '下装', parentId: null, children: [
        { id: '11', name: '牛仔裤', parentId: '10', children: [] },
      ] }]),
      'GET /api/wardrobe/items': request => ok(wardrobePage(rows, request)),
      'GET /api/wardrobe/stats': () => ok({
        totalCount: rows.length, totalValue: 450 * rows.length, avgPurchasePrice: rows.length ? 450 : 0,
        seasonCount: { 冬: rows.length }, categoryCount: { 牛仔裤: rows.length },
      }),
      'POST /api/wardrobe/items': request => {
        rows.push({ ...request.postDataJSON(), id: String(rows.length + 1), categoryName: '牛仔裤' });
        return ok(null);
      },
    });
    const button = name => page.getByRole('button', { name, exact: true });
    const calendar = page.getByRole('dialog', { name: '购买日期日历' });
    const date = button('购买日期');
    await page.goto('/#/pages/goods/wardrobe');
    await expect(page.getByText('暂无衣物', { exact: true })).toBeVisible();
    for (const [index, name] of ['直筒牛仔裤', '微喇牛仔裤'].entries()) {
      await button('新增').click();
      await page.getByRole('textbox', { name: '名称', exact: true }).fill(name);
      await button('衣物分类').click();
      await button('下装 / 牛仔裤').click();
      await button('适用季节冬').click();
      await page.getByRole('spinbutton', { name: '价格', exact: true }).fill('450');
      await expect(date).toHaveText('请选择日期');
      await date.click();
      await expect(calendar.locator('.calendar-day')).toHaveCount(42);
      await expectCalendarWithoutTitle(calendar);
      if (index) {
        await button('上个月').click();
        await waitForMotion(page);
        await page.screenshot({ path: `artifacts/wardrobe-date/${width}-${theme}.png` });
      }
      await expect(calendar).toHaveCSS('opacity', '1');
      const day = calendar.locator('.calendar-day').nth(14);
      const value = await day.getAttribute('aria-label');
      await day.click();
      await expect(calendar).toHaveCount(0);
      await expect(date).toHaveText(value);
      await button('保存').click();
      await expect(button('编辑衣物' + name)).toBeVisible();
      expect(rows[index]).toMatchObject({ name, purchaseDate: value, purchasePrice: 450, categoryId: '11' });
    }
    expect(rows).toHaveLength(2);
    expect(rows[1].purchaseDate).not.toBe(rows[0].purchaseDate);
  });
}

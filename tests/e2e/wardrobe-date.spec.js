const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');

const ok = data => ({ json: { code: 0, message: null, data } });

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`衣橱连续新增两件衣物可分别选择购买日期 ${width} ${theme}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'wardrobe-fixture'));
    const rows = [];
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/wardrobe/categories': ok([{ id: '10', name: '下装', parentId: null, children: [
        { id: '11', name: '牛仔裤', parentId: '10', children: [] },
      ] }]),
      'GET /api/wardrobe/items': () => ok(rows),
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

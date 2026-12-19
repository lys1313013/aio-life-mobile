const { test, expect } = require('./support/test');
const ok = data => ({ json: { code: 0, message: null, data } });

for (const width of [390, 820, 1440]) for (const theme of ['light', 'dark']) {
  test(`首页衣橱显示全部固定衣物，取消最后一件后隐藏 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'wardrobe-pin-fixture'));
    const menu = { path: '/wardrobe', meta: { menuId: 'wardrobe' } };
    const item = { id: '9223372036854775807', name: '米白棉麻衬衫', brand: '棉麻', color: '米白', size: 'M', rating: 2, status: '3', isPinned: 1 };
    const others = [5, 4, 3].map(rating => ({ ...item, rating, id: String(rating), name: '深蓝色通勤轻量外套适合春秋出行和日常搭配 ' + rating }));
    let items = [...others, item], saved, release;
    const pending = new Promise(resolve => { release = resolve; });
    apiMock({
      'GET /api/home/cards': ok([{ cardKey: 'section.wardrobe', title: '衣橱', group: 'section', isEnabled: 1, sortOrder: 0 }]),
      'GET /api/menu/visuals': ok({ menus: [], cards: { 'section.wardrobe': { menuId: 'wardrobe', icon: 'ant-design:skin-outlined' } } }),
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
      'GET /api/dashboard/tasks': ok([]),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/all': ok([menu]),
      'GET /api/quick-nav/candidates': ok([menu]),
      'GET /api/home/sections/wardrobe': async () => { await pending; return ok({ items, refreshInterval: 600 }); },
      'GET /api/wardrobe/categories': ok([]),
      ['GET /api/wardrobe/items/' + item.id]: ok(item),
      ['PUT /api/wardrobe/items/' + item.id]: request => { saved = request.postDataJSON(); items = []; return ok(null); },
    });
    await page.goto('/#/pages/home/index');
    const card = page.locator('[aria-label="衣橱首页卡片"]');
    await expect(card.getByRole('status', { name: '正在加载衣橱' })).toBeVisible();
    const loading = await card.boundingBox();
    release();
    await expect(card.locator('.summary-row')).toHaveCount(4);
    expect(Math.abs((await card.boundingBox()).height - loading.height)).toBeLessThanOrEqual(5);
    await card.screenshot({ path: info.outputPath('wardrobe-home.png') });
    const last = card.getByRole('button', { name: '查看' + item.name });
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    items = [item];
    await card.getByRole('button', { name: '刷新衣橱' }).click();
    await expect(card.locator('.summary-row')).toHaveCount(1);
    await last.click();
    await expect(page).toHaveURL(/wardrobe-edit\?id=9223372036854775807/);
    const pin = page.getByRole('switch', { name: '固定到首页' });
    await expect(pin).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('button', { name: '已送人' })).toHaveAttribute('aria-pressed', 'true');
    await pin.click();
    await page.getByRole('button', { name: '喜爱度 5 颗红心' }).click();
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page).toHaveURL(/pages\/home\/index/);
    await expect(card).toBeHidden();
    expect(saved).toEqual({ rating: 5, isPinned: 0 });
  });
}

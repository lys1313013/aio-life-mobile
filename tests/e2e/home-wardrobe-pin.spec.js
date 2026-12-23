const { test, expect } = require('./support/test');
const { attachmentKey } = require('./fixtures');
const ok = data => ({ json: { code: 0, message: null, data } });

for (const width of [390, 820, 1440]) for (const theme of ['light', 'dark']) {
  test(`首页衣橱显示全部固定衣物，取消最后一件后隐藏 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'wardrobe-pin-fixture'));
    const menu = { path: '/wardrobe', meta: { menuId: 'wardrobe' } };
    const item = { id: '9223372036854775807', name: '米白棉麻衬衫', brand: '棉麻', color: '米白', size: 'M', rating: 2, status: '3', isPinned: 1 };
    const others = [5, 4, 3].map(rating => ({ ...item, rating, id: String(rating), name: '深蓝色通勤轻量外套适合春秋出行和日常搭配 ' + rating }));
    others[0].fileId = attachmentKey(181);
    const photo = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 80;
      canvas.height = 120;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, 80, 120);
      ctx.fillStyle = '#234061';
      ctx.fillRect(20, 10, 40, 100);
      ctx.fillRect(6, 10, 68, 24);
      return canvas.toDataURL('image/png').split(',')[1];
    });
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
      'GET /api/home/sections/wardrobe': async () => {
        await pending;
        return ok({ items: items.map(({ id, name, fileId = null, brand, color, size, rating }) =>
          ({ id, name, fileId, brand, color, size, rating })), refreshInterval: 600 });
      },
      ['GET /api/file/preview/' + others[0].fileId]: { contentType: 'image/png', body: Buffer.from(photo, 'base64') },
      'GET /api/wardrobe/categories': ok([]),
      ['GET /api/wardrobe/items/' + item.id]: ok(item),
      ['PUT /api/wardrobe/items/' + item.id]: request => { saved = request.postDataJSON(); items = []; return ok(null); },
    });
    await page.goto('/#/pages/home/index');
    const card = page.locator('[aria-label="衣橱首页卡片"]');
    await expect(card.getByRole('status', { name: '正在加载衣橱' })).toBeVisible();
    const loading = await card.boundingBox();
    release();
    const shelf = card.getByLabel('固定衣物，左右滑动查看更多', { exact: true });
    const tiles = shelf.getByRole('button');
    await expect(tiles).toHaveText(items.map(row => row.name));
    await expect(card.getByRole('button', { name: '新增衣橱', exact: true })).toHaveCount(0);
    await expect(tiles.first().locator('.summary-cover-image img')).toHaveJSProperty('naturalWidth', 68);
    await expect(tiles.first().locator('.summary-cover-image > div')).toHaveCSS('background-size', 'contain');
    await expect(tiles.nth(1).locator('.category-icon-image')).toBeVisible();
    expect(Math.abs((await card.boundingBox()).height - loading.height)).toBeLessThanOrEqual(5);
    await card.screenshot({ path: info.outputPath('wardrobe-home.png') });
    const last = card.getByRole('button', { name: '查看' + item.name });
    await expect(last).toHaveAccessibleDescription('棉麻 · 米白 · M，喜爱度 2 颗红心');
    await expect(last).not.toBeInViewport();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 0.99 });
    await expect(tiles.first()).not.toBeInViewport();
    items = [item];
    await card.getByRole('button', { name: '刷新衣橱' }).click();
    await expect(card.getByLabel('固定衣物', { exact: true }).getByRole('button')).toHaveCount(1);
    await last.locator('.summary-cover').click();
    await expect(page).toHaveURL(/wardrobe-edit\?id=9223372036854775807/);
    const pin = page.getByRole('switch', { name: '固定到首页' });
    await expect(pin).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('button', { name: '已赠出' })).toHaveAttribute('aria-pressed', 'true');
    await pin.click();
    await page.getByRole('button', { name: '喜爱度 5 颗红心' }).click();
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page).toHaveURL(/pages\/home\/index/);
    await expect(card).toBeHidden();
    expect(saved).toEqual({ rating: 5, isPinned: 0 });
  });
}

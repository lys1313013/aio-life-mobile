const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');

const ok = data => ({ json: { code: 0, message: null, data } });
const coverId = 'b3863ef5-d24e-4120-964e-000000000160';
// 两种蓝色只有绿通道不同。磨砂应透出蓝色，同时消除细条纹。
const cover = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200">
  <pattern id="stripes" width="16" height="16" patternUnits="userSpaceOnUse">
    <rect width="16" height="16" fill="#0060ff"/><rect width="8" height="16" fill="#00e0ff"/>
  </pattern>
  <rect width="320" height="200" fill="url(#stripes)"/>
</svg>`;

for (const colorScheme of ['light', 'dark']) {
  test(`悬浮新增按钮在封面上透色并模糊条纹，滚到留白处仍可点击 ${colorScheme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width: 390, height: 850 });
    await page.emulateMedia({ colorScheme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'floating-action-fixture'));
    const items = Array.from({ length: 9 }, (_, i) => ({
      id: String(i + 1), title: '模拟视频 ' + (i + 1), status: 'in_progress', durationSeconds: 60,
      coverState: i === 7 ? 'READY' : 'NONE', coverFileId: i === 7 ? coverId : null,
    }));
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: [] }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
      'GET /api/b-video/getStatusCount': ok({ in_progress: items.length }),
      'GET /api/b-video/statistics': ok({ studiedSeconds: 0, unstudiedSeconds: items.length * 60 }),
      'GET /api/b-video/query': ok({ items, total: items.length }),
      ['GET /api/file/preview/' + coverId]: { contentType: 'image/svg+xml', body: cover },
    });
    await page.goto('/#/pages/records/video');
    const add = page.getByRole('button', { name: '新增视频', exact: true });
    const poster = page.locator('.video-page-active .video-cover-image');
    await expect.poll(() => poster.locator('img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    await expect(add).toBeEnabled();
    await waitForMotion(page);

    const button = await add.boundingBox();
    const offset = async () => {
      const box = await poster.boundingBox();
      return box.y + box.height / 2 - button.y - button.height / 2;
    };
    await page.locator('.video-pager').hover();
    await page.mouse.wheel(0, Math.round(await offset()));
    await expect.poll(async () => Math.abs(await offset())).toBeLessThan(2);
    const png = await add.screenshot({ path: info.outputPath('glass.png'), scale: 'css' });
    const paint = await page.evaluate(async data => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.drawImage(image, 0, 0);
      // 取圆内上方一行，避开高光边缘和中间的加号。
      const row = ctx.getImageData(image.width / 4, image.height / 4, image.width / 2, 1).data;
      const green = row.filter((_, i) => i % 4 === 1);
      let blue = 0;
      for (let i = 0; i < row.length; i += 4) blue += row[i + 2] - row[i];
      return { tint: blue / green.length, stripes: Math.max(...green) - Math.min(...green) };
    }, png.toString('base64'));
    expect(paint.tint, '底色过厚会遮住封面颜色').toBeGreaterThan(65);
    expect(paint.stripes, '背景模糊失效时仍能看清条纹').toBeLessThan(35);

    await page.mouse.wheel(0, 10000);
    const last = page.getByRole('button', { name: '编辑视频：模拟视频 9', exact: true });
    await expect(last).toBeInViewport({ ratio: 0.99 });
    await expect(add).toHaveCSS('border-width', '0px');
    expect(await add.evaluate(el => getComputedStyle(el, '::after').borderWidth)).toBe('0px');
    await expect(add).not.toHaveCSS('box-shadow', /inset/);
    await add.click();
    await expect(page.getByRole('region', { name: '新增学习视频', exact: true })).toBeVisible();
  });
}

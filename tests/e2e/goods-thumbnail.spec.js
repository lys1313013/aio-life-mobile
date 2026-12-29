const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');
const { deviceStatistics } = require('./support/device-statistics');
const { wardrobePage } = require('./support/wardrobe-page');
const ok = data => ({ json: { code: 0, message: null, data } });

for (const route of ['devices', 'wardrobe', 'household']) {
  test(`${route} 列表圆角贴合方图、竖图和横图的实际边缘`, async ({ page, apiMock }, info) => {
    const sizes = [[300, 300], [200, 300], [500, 300]];
    const items = sizes.map((_, i) => ({
      id: String(i + 1), name: ['方图', '竖图', '横图'][i], type: '1', status: route === 'household' ? 1 : '1',
      fileId: '11111111-1111-4111-8111-11111111111' + i, purchasePrice: 100, purchaseDate: '2026-10-01',
    }));
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'thumbnail-fixture'));
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      'GET /api/userDictType/getByDictType': ok({ dictDetailList: [{ id: '1', dictLabel: '模拟分类' }] }),
      'GET /api/sysDictType/getByDictType': ok({ dictDetailList: [{ value: '1', label: '使用中' }] }),
      'GET /api/device/query': ok({ items, total: items.length }),
      'GET /api/device/statistics': ok(deviceStatistics(items)),
      'GET /api/household/items': ok({ items, total: items.length }),
      'GET /api/wardrobe/items': request => ok(wardrobePage(items, request)),
      'GET /api/wardrobe/categories': ok([]),
      'GET /api/wardrobe/stats': ok({ totalCount: 3, totalValue: 300, avgPurchasePrice: 100 }),
      ...Object.fromEntries(sizes.map(([width, height], i) => ['GET /api/file/preview/' + items[i].fileId, {
        contentType: 'image/svg+xml',
        body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#32648d"/><circle cx="50%" cy="50%" r="70" fill="#88ded1"/></svg>`,
      }])),
    });
    await page.setViewportSize({ width: 440, height: 960 });
    await page.goto('/#/pages/goods/' + route);
    const images = page.locator((route === 'devices' ? '.device-page-active ' : '') + '.goods-media-loaded .goods-thumbnail');
    for (const width of [440, 320, 1100]) {
      await page.setViewportSize({ width, height: 960 });
      await expect(images).toHaveCount(3);
      await waitForMotion(page);
      await expect.poll(() => images.evaluateAll(nodes => nodes.length === 3 && nodes.every(node => {
        const rect = node.getBoundingClientRect(), frame = node.closest('.goods-media').getBoundingClientRect();
        const img = node.querySelector('img'), ratio = img.naturalWidth / img.naturalHeight;
        return getComputedStyle(node).borderRadius === '10px'
          && Math.abs(rect.width - Math.min(frame.width, frame.height * ratio)) < 1
          && Math.abs(rect.height - Math.min(frame.height, frame.width / ratio)) < 1
          && Math.abs(rect.x + rect.width / 2 - frame.x - frame.width / 2) < 1
          && Math.abs(rect.y + rect.height / 2 - frame.y - frame.height / 2) < 1;
      }))).toBe(true);
      if (width === 440) await page.screenshot({ path: info.outputPath(route + '.png') });
    }
  });
}

const { wardrobePage } = require('./support/wardrobe-page');
const { test, expect } = require('./support/test');
const { attachmentKey } = require('./fixtures');
const { waitForMotion } = require('./support/motion');

const ok = data => ({ json: { code: 0, message: null, data } });
const image = { contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="150"><rect width="200" height="150" fill="#4477aa"/></svg>' };
const photo = attachmentKey(731);
const cloth = { id: '1', name: '米白衬衫', fileId: photo, isPinned: 0, status: '1', rating: 2, season: ['春'], purchasePrice: 120 };
const record = { id: '2', title: '剧场演出', eventDate: '2026-12-01', eventType: '1', files: [{ id: photo }] };
const cases = [
  {
    name: '活动封面', route: 'records/activity', label: '重试封面', host: '.record-cover', result: '.record-cover-image img',
    endpoints: {
      'GET /api/sysDictType/getByDictType': ok({ dictDetailList: [{ value: '1', label: '演出' }] }),
      'GET /api/event-records': ok({ items: [record, { ...record, id: '3', title: '户外音乐节', files: [] }], total: 2 }),
    },
  },
  {
    name: '衣物照片', route: 'goods/wardrobe', label: '重试衣物照片', host: '.item-photo', result: 'uni-image.item-image img',
    endpoints: {
      'GET /api/wardrobe/categories': ok([]),
      'GET /api/wardrobe/items': request => ok(wardrobePage([cloth, { ...cloth, id: '4', name: '深蓝长裤', fileId: null }], request)),
      'GET /api/wardrobe/stats': ok({ totalCount: 2, totalValue: 240, avgPurchasePrice: 120, seasonCount: { 春: 2 }, categoryCount: {} }),
    },
  },
  {
    name: '对象存储缩略图', route: 'admin/storage', label: '重试图片加载', host: '.storage-thumbnail', result: '.storage-image img',
    preview: '/api/system/storage/preview',
    endpoints: {
      'GET /api/system/storage/objects': ok({ bucket: 'simulated', nextCursor: null, prefix: '', items: [
        { key: 'shirt.png', size: 300, previewable: true, directory: false, lastModified: '2026-12-01T08:00:00Z' },
        { key: 'folder/', size: 0, previewable: false, directory: true, lastModified: null },
      ] }),
    },
  },
];

for (const item of cases) {
  test(item.name + '失败后只重试当前图片，不误开编辑和预览', async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'image-retry-fixture'));
    let release, reads = 0;
    const pending = new Promise(resolve => { release = resolve; });
    apiMock({
      'GET /api/user/info': ok({ id: '1', roles: ['admin'], nickname: '模拟管理员' }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      ...item.endpoints,
      ['GET ' + (item.preview || '/api/file/preview/' + photo)]: async request => {
        expect(request.headers().authorization).toMatch(/^Bearer /);
        if (item.preview) expect(new URL(request.url()).searchParams.get('key')).toBe('shirt.png');
        if (++reads === 1) return { status: 404, json: { code: 1, message: '模拟图片读取失败', data: null } };
        await pending;
        return image;
      },
    });
    await page.goto('/#/pages/' + item.route);
    const retry = page.getByRole('button', { name: item.label, exact: true });
    const host = page.locator(item.host).filter({ has: retry });
    await expect(retry).toBeVisible();
    await waitForMotion(page);
    const before = await host.boundingBox();
    await page.screenshot({ path: info.outputPath('failed.png') });
    // 缺图占位和重试按钮不能叠在同一点，窄屏也要留出独立的点击区。
    const action = await retry.boundingBox();
    expect(Math.min(action.width, action.height)).toBeGreaterThanOrEqual(44);
    const icons = host.locator('.category-icon-image');
    await expect(icons).toHaveCount(item.route === 'goods/wardrobe' ? 2 : 1);
    if (item.route === 'goods/wardrobe') {
      const shirt = await icons.first().boundingBox();
      expect(shirt.y + shirt.height).toBeLessThanOrEqual(action.y + 1);
    }
    if (item.route === 'records/activity') {
      const missing = page.getByRole('button', { name: '编辑活动：户外音乐节', exact: true });
      await expect(missing.locator('.record-cover .category-icon-image')).toHaveCount(1);
      await expect(missing.getByRole('button', { name: item.label })).toHaveCount(0);
    }
    try {
      await retry.click();
      await expect.poll(() => reads).toBe(2);
      const busy = page.locator(item.host).filter({ has: page.getByRole('status') });
      await expect(busy).toBeVisible();
      expect(await busy.boundingBox()).toEqual(before);
      await expect(retry).toHaveCount(0);
      await page.screenshot({ path: info.outputPath('pending.png') });
    } finally { release(); }
    const loaded = page.locator(item.host).filter({ has: page.locator(item.result) });
    await expect(loaded.locator(item.result)).toHaveJSProperty('naturalWidth', 200);
    expect(await loaded.boundingBox()).toEqual(before);
    await expect(page).toHaveURL(new RegExp('/pages/' + item.route + '$'));
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('loaded.png') });
    expect(reads).toBe(2);
  });
}

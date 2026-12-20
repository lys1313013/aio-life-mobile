const { wardrobePage } = require('./support/wardrobe-page');
const { test, expect } = require('./support/test');
const { waitForMotion } = require('./support/motion');

const ok = data => ({ json: { code: 0, message: null, data } });
const fileId = '22222222-2222-4222-8222-222222222222';

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`衣物照片裁剪、重试和重新取景 ${width} ${theme}`, async ({ page, apiMock }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'wardrobe-fixture'));
    const uploads = [], discarded = [], writes = [];
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/wardrobe/categories': ok([]),
      'POST /api/file/upload': async request => {
        const form = await new Response(request.postDataBuffer(), { headers: { 'Content-Type': request.headers()['content-type'] } }).formData();
        uploads.push({ type: form.get('bizType'), bytes: Buffer.from(await form.get('file').arrayBuffer()) });
        if (uploads.length === 1) await gate;
        if (uploads.length === 1) return { json: { code: 1, message: '模拟上传失败' } };
        return ok({ id: fileId });
      },
      ['DELETE /api/wardrobe/draft-photos/' + fileId]: () => { discarded.push(fileId); return ok(null); },
      'POST /api/wardrobe/items': req => { writes.push(req.postDataJSON()); return ok(null); },
      'GET /api/wardrobe/items': request => ok(wardrobePage([], request)),
      'GET /api/wardrobe/stats': ok({ totalCount: 0, totalValue: 0, avgPurchasePrice: 0, seasonCount: {}, categoryCount: {} }),
    });
    const button = name => page.getByRole('button', { name, exact: true });
    const dialog = page.getByRole('dialog', { name: '裁剪衣物照片' });
    const confirm = dialog.getByRole('button', { name: '确认裁剪' });
    const shot = async stage => {
      await waitForMotion(page);
      await page.screenshot({ path: `artifacts/wardrobe-crop/${width}-${theme}-${stage}.png` });
    };
    await page.goto('/#/pages/goods/wardrobe-edit');
    await page.getByRole('textbox', { name: '名称', exact: true }).fill('蓝色短袖');
    // 横图左侧为红色，右侧为蓝色。将右侧衣物拖入画框，校验服务端收到的实际像素。
    const png = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 900;
      canvas.height = 600;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#c84040';
      ctx.fillRect(0, 0, 450, 600);
      ctx.fillStyle = '#214b90';
      ctx.fillRect(450, 0, 450, 600);
      ctx.fillStyle = '#91bcff';
      ctx.fill(new Path2D('M620 118 Q675 200 730 118 L855 196 805 283 778 254 778 484 572 484 572 254 545 283 495 196Z'));
      return canvas.toDataURL().split(',')[1];
    });
    const chooser = page.waitForEvent('filechooser');
    await button('上传衣物照片').click();
    await (await chooser).setFiles({ name: 'shirt.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await expect(confirm).toBeEnabled();
    await waitForMotion(page);
    const frame = dialog.locator('.crop-frame');
    const area = await frame.boundingBox();
    const drag = async () => {
      await page.mouse.move(area.x + area.width * 0.9, area.y + area.height / 2);
      await page.mouse.down();
      await page.mouse.move(area.x + area.width * 0.15, area.y + area.height / 2, { steps: 8 });
      await page.mouse.up();
    };
    const touch = await page.context().newCDPSession(page);
    const gesture = (type, ...xs) => touch.send('Input.dispatchTouchEvent', {
      type, touchPoints: xs.map((x, id) => ({ x: area.x + x, y: area.y + area.height / 2, id })),
    });
    const mid = area.width / 2;
    await gesture('touchStart', mid - 40, mid + 40);
    await gesture('touchMove', mid - 80, mid + 80);
    await gesture('touchEnd');
    await expect(dialog.getByText('200%', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: '重置' }).click();
    await expect(dialog.locator('.crop-image')).toHaveCSS('left', `-${area.width / 2}px`);
    if (width === 390) {
      await gesture('touchStart', area.width * 0.9);
      await gesture('touchMove', area.width * 0.15);
      await gesture('touchEnd');
    } else await drag();
    await touch.detach();
    await shot('crop');
    expect(uploads).toHaveLength(0);
    await confirm.click();
    await expect(dialog).toHaveCount(0);
    const progress = page.getByRole('status', { name: '正在上传衣物照片' });
    await expect(progress).toBeVisible();
    await expect.poll(() => uploads.length).toBe(1);
    await expect(button('保存')).toBeDisabled();
    await expect(button('取消')).toBeEnabled();
    const brand = page.getByRole('textbox', { name: '品牌', exact: true });
    await brand.fill('模拟品牌');
    await brand.blur();
    await shot('uploading');
    release();
    await expect(page.getByRole('alert')).toHaveText('模拟上传失败');
    await expect(button('保存')).toBeDisabled();
    await shot('failed');
    await button('重试上传衣物照片').click();
    await expect(button('保存')).toBeEnabled();
    await expect(brand).toHaveValue('模拟品牌');
    await expect(progress).toHaveCount(0);
    await expect(dialog).toHaveCount(0);
    await expect(button('预览衣物照片')).toBeEnabled();
    await shot('result');
    expect(uploads).toHaveLength(2);
    expect(uploads[1].type).toBe('wardrobe_item_cover');
    const result = await page.evaluate(async base64 => {
      const photo = new Image();
      photo.src = 'data:image/jpeg;base64,' + base64;
      await photo.decode();
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.drawImage(photo, 0, 0, 30, 40);
      return [photo.width, photo.height, ...ctx.getImageData(2, 2, 1, 1).data];
    }, uploads[1].bytes.toString('base64'));
    expect(result.slice(0, 2)).toEqual([1200, 1600]);
    expect(result[4]).toBeGreaterThan(result[2]);
    await button('裁剪衣物照片').click();
    await expect(confirm).toBeEnabled();
    await waitForMotion(page);
    await dialog.locator('.crop-slider').click();
    await expect(dialog.getByText('100%', { exact: true })).toHaveCount(0);
    await dialog.getByRole('button', { name: '取消' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(button('预览衣物照片')).toBeEnabled();
    expect(uploads).toHaveLength(2);
    if (theme === 'light') {
      await button('取消').click();
      await expect.poll(() => discarded).toEqual([fileId]);
      expect(writes).toEqual([]);
    } else {
      await button('保存').click();
      await expect(page).toHaveURL(/wardrobe$/);
      await expect(button('保存')).toHaveCount(0);
      expect(writes).toMatchObject([{ name: '蓝色短袖', brand: '模拟品牌', fileId }]);
      expect(discarded).toEqual([]);
    }
  });
}

for (const action of ['上传中返回', '刷新文档']) {
  test('衣物照片放弃草稿时清理附件 ' + action, async ({ page, apiMock }) => {
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'wardrobe-fixture'));
    let release, started = false;
    const gate = new Promise(resolve => { release = resolve; });
    const deletes = [];
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/wardrobe/categories': ok([]),
      'GET /api/wardrobe/items': request => ok(wardrobePage([], request)),
      'GET /api/wardrobe/stats': ok({ totalCount: 0, totalValue: 0, avgPurchasePrice: 0, seasonCount: {}, categoryCount: {} }),
      'POST /api/file/upload': async () => { started = true; await gate; return ok({ id: fileId }); },
      ['DELETE /api/wardrobe/draft-photos/' + fileId]: request => {
        deletes.push(request.headers().authorization === 'Bearer wardrobe-fixture');
        return ok(null);
      },
    });
    const button = name => page.getByRole('button', { name, exact: true });
    await page.goto('/#/pages/goods/wardrobe');
    await button('新增').click();
    const chooser = page.waitForEvent('filechooser');
    await button('上传衣物照片').click();
    await (await chooser).setFiles({ name: 'photo.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jG2kAAAAASUVORK5CYII=', 'base64') });
    await button('用原图').click();
    await expect.poll(() => started).toBe(true);
    if (action === '上传中返回') {
      await button('取消').click();
      await expect(button('新增')).toBeVisible();
      release();
    } else {
      release();
      await expect(button('保存')).toBeEnabled();
      await page.reload();
    }
    await expect.poll(() => deletes).toEqual([true]);
  });
}

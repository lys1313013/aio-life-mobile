const { expectAnnouncementOnly } = require('./support/loading');
const { test, expect } = require('./support/test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { icons } = require('../../src/services/icons/catalog.generated.json');
const spacing = require('../../src/styles/spacing.json');
const { pullDown } = require('./gestures');
const { attachmentKey } = require('./fixtures');
const { stableBox } = require('./support/geometry');
const { waitForMotion } = require('./support/motion');
const { deviceStatistics } = require('./support/device-statistics');
const ok = data => ({ json: { code: 0, message: null, data } });
const gate = () => { let release; const promise = new Promise(resolve => { release = resolve; }); return { promise, release }; };
const id = '9223372036854775807';
const device = { id, name: '模拟设备长名称', spec: '模拟配置和容量', type: '81', status: '1', purchasePrice: 100, remark: '需要保留的备注', fileId: '' };
const types = { dictDetailList: [{ id: '81', dictLabel: '模拟电脑' }] };
const statuses = { dictDetailList: [{ label: '使用中', value: '1' }] };
const deviceAvif = readFileSync(path.join(__dirname, '../fixtures/device-preview.avif'));
function fixtures() {
  return {
    'GET /api/home/cards': ok([{ cardKey: 'section.device', title: '设备', group: 'section', isEnabled: 1, sortOrder: 0 }]),
    'GET /api/menu/visuals': ok({ menus: [], cards: {} }),
    'GET /api/user/info': ok({ id: '1', nickname: '模拟用户' }),
    'GET /api/dashboard/tasks': ok([]),
    'GET /api/auth/secondary-lock/menus': ok([]),
    'GET /api/menu/all': ok([{ path: '/my-hub/device', meta: { menuId: 'device' } }]),
    'GET /api/quick-nav/candidates': ok([{ path: '/my-hub/device' }]),
    'GET /api/home/sections/device': ok({ items: [{ id, name: device.name, fileId: null, typeIcon: null, typeColor: null, usageDays: 10, dailyCost: 10 }], refreshInterval: 600 }),
    ['GET /api/device/' + id]: ok(device),
    'GET /api/device/query': ok({ items: [device], total: 1 }),
    'GET /api/device/statistics': ok(deviceStatistics([device])),
    'GET /api/userDictType/getByDictType': ok(types),
    'GET /api/sysDictType/getByDictType': ok(statuses),
  };
}

async function openDeviceShelf(page, apiMock, height = 844) {
  await page.setViewportSize({ width: 390, height });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'device-shelf-fixture'));
  const names = ['Macbook Pro', 'Airpod Pro3', 'mac mini', '桌面显示器支架与充电底座', '随身听'];
  const items = names.map((name, i) => ({
    id: i === 4 ? id : String(i + 1), name, fileId: attachmentKey(170 + i), rating: 5,
    typeIcon: null, typeColor: null, purchasePrice: 200, purchaseDate: '2026-01-01', usageDays: 100, dailyCost: 2,
  }));
  // 透明图、浅灰底深色机身、浅灰底白色机身混排。
  const images = await page.evaluate(() => [null, '#f5f5f7', '#f5f5f7'].map((background, index) => {
    const canvas = document.createElement('canvas');
    canvas.width = 160; canvas.height = 80;
    const ctx = canvas.getContext('2d');
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.fillStyle = index === 2 ? '#ffffff' : '#414649';
    ctx.fillRect(8, 10, 144, 60);
    if (!background) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(3, 5, 1, 1);
    }
    return canvas.toDataURL('image/png').split(',')[1];
  }));
  const state = { pending: null };
  apiMock({
    ...fixtures(),
    'GET /api/home/sections/device': async () => {
      if (state.pending) await state.pending;
      return ok({ items, refreshInterval: 600 });
    },
    ...Object.fromEntries(items.map((item, index) => ['GET /api/file/preview/' + item.fileId,
      { contentType: 'image/png', body: Buffer.from(images[index % images.length], 'base64') }])),
    ['GET /api/device/' + id]: ok({ ...device, name: names[4] }),
  });
  await page.goto('/#/pages/home/index');
  const card = page.getByLabel('设备首页卡片', { exact: true });
  const shelf = card.getByLabel('固定设备，左右滑动查看更多', { exact: true });
  const tiles = shelf.getByRole('button');
  const first = shelf.getByRole('button', { name: '查看' + names[0], exact: true });
  const last = shelf.getByRole('button', { name: '查看' + names[4], exact: true });
  await expect(tiles).toHaveText(names);
  return { state, card, shelf, tiles, first, last, names };
}

test('首页设备封面保留透明背景和原比例，按卡片内宽显示等大的三列或四列', async ({ page, apiMock }, info) => {
  const { card, shelf, tiles, first } = await openDeviceShelf(page, apiMock);
  await expect(first.locator('.summary-cover-image img')).toHaveJSProperty('naturalWidth', 160);
  await expect(first).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const product = shelf.getByRole('button', { name: '查看Airpod Pro3', exact: true });
  await expect(product.locator('.summary-cover-image img')).toHaveJSProperty('naturalWidth', 144);
  await expect(product.locator('.summary-cover-image')).toHaveCSS('filter', 'none');
  await expect(product).toHaveCSS('box-shadow', 'none');
  await expect(first.locator('.summary-cover')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(first.locator('.summary-cover-image > div')).toHaveCSS('background-size', 'contain');
  const white = shelf.getByRole('button', { name: '查看mac mini', exact: true });
  await expect(white.locator('.summary-cover-image img')).toHaveJSProperty('naturalWidth', 160);
  const sample = (tile, x, y) => tile.locator('.summary-cover-image img').evaluate((image, point) => {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.drawImage(image, 0, 0);
    return Array.from(ctx.getImageData(point.x, point.y, 1, 1).data);
  }, { x, y });
  expect(await sample(first, 3, 5)).toEqual([0, 0, 0, 0]);
  expect(await sample(white, 0, 0)).toEqual([0, 0, 0, 0]);
  expect(await sample(white, 80, 5)).toEqual([245, 245, 247, 255]);
  expect(await sample(white, 80, 40)).toEqual([255, 255, 255, 255]);
  for (const [width, visible] of [[320, 3], [540, 4], [820, 3], [1440, 3], [390, 3]]) {
    await page.setViewportSize({ width, height: 844 });
    const bounds = await stableBox(shelf);
    await expect.poll(() => tiles.evaluateAll((buttons, viewport) => {
      const rects = buttons.map(el => el.getBoundingClientRect());
      return {
        visible: rects.filter(r => r.left >= viewport.x - 1 && r.right <= viewport.x + viewport.width + 1).length,
        equal: rects.every(r => r.width === rects[0].width && r.height === rects[0].height && r.top === rects[0].top),
        fits: buttons.slice(0, 3).every(el => {
          const text = el.querySelector('.shelf-name');
          return text.scrollWidth <= text.clientWidth;
        }),
      };
    }, bounds)).toEqual({ visible, equal: true, fits: true });
  }
  await card.screenshot({ path: info.outputPath('device-shelf.png') });
});

async function swipe(client, x, y, dx, dy) {
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 8; i++) {
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 8, y: y + dy * i / 8 }] });
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('首页设备横滑不误开编辑，刷新和返回保留位置', async ({ page, apiMock }) => {
  const { state, card, shelf, first, last, names } = await openDeviceShelf(page, apiMock);
  const pending = gate();
  const box = await stableBox(shelf);
  const x = box.x + box.width * .86, y = box.y + box.height / 2;
  const client = await page.context().newCDPSession(page);
  try {
    await swipe(client, x, y, -box.width * .72, 0);
    await expect(last).toBeInViewport({ ratio: .99 });
    await expect(first).not.toBeInViewport();
    await expect(page).toHaveURL(/pages\/home\/index/);
    const before = await stableBox(last);
    state.pending = pending.promise;
    await card.getByRole('button', { name: '刷新设备', exact: true }).click();
    await expect(card).toHaveAttribute('aria-busy', 'true');
    await expect(last).toBeInViewport({ ratio: .99 });
    pending.release();
    await expect(card).toHaveAttribute('aria-busy', 'false');
    expect((await stableBox(last)).x).toBeCloseTo(before.x, 0);
    await last.locator('.summary-cover-image').click();
    await expect(page).toHaveURL(new RegExp('device-edit\\?id=' + id + '$'));
    const editor = page.getByRole('region', { name: '编辑设备' });
    await expect(editor.getByRole('textbox', { name: '名称', exact: true })).toHaveValue(names[4]);
    await editor.getByRole('button', { name: '取消', exact: true }).click();
    await expect(page).toHaveURL(/pages\/home\/index/);
    await waitForMotion(page);
    await expect(last).toBeInViewport({ ratio: .99 });
    const start = await stableBox(last);
    await page.mouse.move(box.x + box.width * .1, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, start.y + start.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(first).toBeInViewport({ ratio: .99 });
    await expect(page).toHaveURL(/pages\/home\/index/);
  } finally {
    pending.release();
    await client.detach();
  }
});

test.describe('首页设备触屏滚动', () => {
  test.use({ hasTouch: true });
  test('来回横滑后可从设备图片直接上滑首页', async ({ page, apiMock }) => {
    // 短视口让只有一张设备卡的首页也可以纵向滚动。
    const { shelf, first, last } = await openDeviceShelf(page, apiMock, 230);
    // 让设备图移出底栏遮挡区。scrollIntoView 会计入底栏预留空间，在短屏上直接滚到底。
    const scroll = page.locator('.dashboard-scroll > .uni-scroll-view > .uni-scroll-view');
    const initial = await stableBox(shelf);
    await scroll.evaluate((el, center) => el.scrollBy(0, center - el.clientHeight / 2), initial.y + initial.height / 2);
    await expect(first).toBeInViewport({ ratio: .99 });
    const box = await stableBox(shelf);
    const y = box.y + box.height * .4;
    const client = await page.context().newCDPSession(page);
    try {
      await swipe(client, box.x + box.width * .88, y, -box.width * .72, 3);
      await expect(last).toBeInViewport({ ratio: .99 });
      await swipe(client, box.x + box.width * .11, y, box.width * .78, -3);
      await expect(first).toBeInViewport({ ratio: .99 });
      expect((await stableBox(first)).y).toBeCloseTo(box.y, 0);
      const picture = await stableBox(shelf.locator('.shelf-picture').nth(1));
      await swipe(client, picture.x + picture.width / 2, picture.y + picture.height / 2, 2, -76);
      await expect.poll(async () => (await first.boundingBox())?.y).toBeLessThan(box.y - 10);
      await expect(page).toHaveURL(/pages\/home\/index/);
    } finally {
      await client.detach();
    }
  });
});

test('设备墙刷新换图后忽略旧下载，清空照片后只保留分类图标', async ({ page, apiMock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'device-image-fixture'));
  const oldId = attachmentKey(161), newId = attachmentKey(162);
  const pending = gate();
  let fileId = oldId, oldDownloads = 0, newDownloads = 0;
  apiMock({
    ...fixtures(),
    'GET /api/device/query': () => ok({ items: [{ ...device, fileId }], total: 1 }),
    ['GET /api/file/preview/' + oldId]: async () => {
      oldDownloads++;
      await pending.promise;
      return { status: 404 };
    },
    ['GET /api/file/preview/' + newId]: () => {
      newDownloads++;
      return { contentType: 'image/avif', body: deviceAvif };
    },
  });
  try {
    await page.goto('/#/pages/goods/devices');
    const scroller = '.category-pager-scroll:has(.device-page-active)';
    const cover = page.locator('.device-page-active .goods-media');
    await expect(cover.getByRole('status', { name: '正在加载设备图片' })).toBeVisible();
    await expect.poll(() => oldDownloads).toBe(1);
    fileId = newId;
    await pullDown(page, scroller);
    const preview = cover.getByRole('button', { name: '预览' + device.name + '照片', exact: true });
    await expect(preview).toBeEnabled();
    const url = await preview.locator('img').getAttribute('src');
    const oldResponse = page.waitForResponse(r => new URL(r.url()).pathname === '/api/file/preview/' + oldId);
    pending.release();
    // 下载器在 404 响应头处抛错，浏览器可能取消未读取的响应体。
    expect((await oldResponse).status()).toBe(404);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(preview.locator('img')).toHaveAttribute('src', url);
    await expect(page.locator(scroller).locator('.uni-scroll-view-refresher')).toHaveCSS('height', '0px');
    fileId = null;
    await pullDown(page, scroller);
    await expect(cover.locator('.category-icon-image')).toBeVisible();
    await expect(cover.getByRole('button')).toHaveCount(0);
    expect([oldDownloads, newDownloads]).toEqual([1, 1]);
  } finally { pending.release(); }
});

test('设备卡片点照片只预览，点底部状态进入编辑后同样看图并保留草稿', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 740 });
  const record = { ...device, fileId: attachmentKey(151) };
  let downloads = 0;
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'device-image-fixture'));
  apiMock({
    ...fixtures(),
    'GET /api/device/query': ok({ items: [record], total: 1 }),
    ['GET /api/file/preview/' + record.fileId]: () => {
      downloads++;
      return { contentType: 'image/avif', body: deviceAvif };
    },
  });
  await page.goto('/#/pages/goods/devices');
  const active = page.locator('.device-page-active');
  const preview = active.getByRole('button', { name: '预览' + record.name + '照片', exact: true });
  const editor = page.getByRole('region', { name: '编辑设备', exact: true });
  await preview.click();
  const dialog = page.getByRole('dialog', { name: record.name + '照片', exact: true });
  await expect(dialog.locator('.viewer-tint')).toHaveCSS('opacity', '1');
  await waitForMotion(page);
  await expect(dialog.locator('.viewer-image img')).toHaveJSProperty('naturalWidth', 8);
  const frame = await stableBox(dialog.locator('.viewer-picture'));
  await page.screenshot({ path: info.outputPath('device-list-photo.png') });
  await expect(editor).toHaveCount(0);
  expect(downloads).toBe(1);
  await dialog.locator('.viewer-stage').click();
  await expect(dialog).toHaveCount(0);
  await expect(preview).toBeVisible();
  await active.getByRole('button', { name: '编辑设备', exact: true }).getByText('使用中', { exact: true }).click();
  const field = editor.getByRole('textbox', { name: '名称', exact: true });
  await expect(field).toHaveValue(record.name);
  await field.fill('尚未保存的设备');
  const trigger = editor.getByRole('button', { name: '预览附件', exact: true });
  await trigger.scrollIntoViewIfNeeded();
  await expect(trigger).toBeEnabled();
  await waitForMotion(page);
  const before = await stableBox(trigger);
  const requests = downloads;
  await trigger.click();
  const editing = page.getByRole('dialog', { name: '尚未保存的设备照片', exact: true });
  await expect(editing.locator('.viewer-tint')).toHaveCSS('opacity', '1');
  await waitForMotion(page);
  await expect(editor.locator('.attachment-tile')).toHaveCSS('opacity', '0');
  const picture = editing.locator('.viewer-picture');
  expect(await stableBox(picture)).toEqual(frame);
  await page.screenshot({ path: info.outputPath('device-edit-photo.png') });
  const stage = editing.locator('.viewer-stage');
  await stage.dblclick();
  await waitForMotion(page);
  expect((await stableBox(picture)).width).toBeGreaterThan(frame.width * 2);
  await stage.dblclick();
  await waitForMotion(page);
  expect(await stableBox(picture)).toEqual(frame);
  const x = frame.x + frame.width / 2, y = frame.y + frame.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 145, { steps: 8 });
  await page.mouse.up();
  await expect(editing).toHaveCount(0);
  await expect(editor.locator('.attachment-tile')).toHaveCSS('opacity', '1');
  expect(await stableBox(trigger)).toEqual(before);
  // 触摸开始和结束后仍需派发轻点，双击缩放时不能把第一次轻点误判为关闭。
  await trigger.click();
  await expect(editing.locator('.viewer-tint')).toHaveCSS('opacity', '1');
  await waitForMotion(page);
  const touch = await page.context().newCDPSession(page);
  async function tapPhoto() {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  try {
    await tapPhoto();
    await tapPhoto();
    await expect.poll(async () => (await picture.boundingBox())?.width).toBeGreaterThan(frame.width * 2);
    await waitForMotion(page);
    await tapPhoto();
    await expect(editing).toHaveCount(0);
  } finally {
    await touch.detach();
  }
  await expect(field).toHaveValue('尚未保存的设备');
  expect(downloads).toBe(requests);
});

for (const width of [390, 820, 1440]) for (const theme of ['light', 'dark']) {
  test(`首页和列表复用同一设备分类图标，设备墙可单独重试图片 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'device-image-fixture'));
    const failedDevice = { ...device, name: '模拟平板', fileId: attachmentKey(150) };
    const noPhotoDevice = { ...device, id: '82', name: '无照片的模拟平板', fileId: null };
    const withPhotoDevice = { ...device, id: '83', name: '有照片的模拟平板', fileId: attachmentKey(151) };
    const items = [failedDevice, noPhotoDevice, withPhotoDevice];
    const tabletType = { id: device.type, dictLabel: '平板电脑', icon: 'svg:ipad', color: '#6381a1' };
    let pending = gate(), recovered = false;
    let failedDownloads = 0, otherDownloads = 0;
    apiMock({
      ...fixtures(),
      'GET /api/home/sections/device': ok({ items: items.map(({ id, name, fileId }) => ({
        id, name, fileId, typeIcon: tabletType.icon, typeColor: tabletType.color, usageDays: 10, dailyCost: 10,
      })), refreshInterval: 600 }),
      'GET /api/device/query': ok({ items, total: items.length }),
      'GET /api/device/statistics': ok(deviceStatistics(items)),
      'GET /api/userDictType/getByDictType': ok({ dictDetailList: [tabletType] }),
      ['GET /api/file/preview/' + failedDevice.fileId]: async request => {
        expect(request.headers().authorization).toBe('Bearer device-image-fixture');
        failedDownloads++;
        await pending.promise;
        if (recovered) return { contentType: 'image/avif', body: deviceAvif };
        return theme === 'light' ? { status: 404 } : { contentType: 'image/png', body: '模拟无效图片' };
      },
      ['GET /api/file/preview/' + withPhotoDevice.fileId]: request => {
        otherDownloads++;
        expect(request.headers().authorization).toBe('Bearer device-image-fixture');
        return { contentType: 'image/avif', body: deviceAvif };
      },
    });

    const fallbackIcon = '.category-icon-image img:not(.mobile-button img)';
    async function checkFallback(container, failed, missing, photo, loadingLabel, screenshot) {
      await expect(failed.getByRole('status', { name: loadingLabel })).toBeVisible();
      const before = await stableBox(failed);
      pending.release();
      const fallback = failed.locator(fallbackIcon);
      await expect(fallback).toBeVisible();
      const source = await fallback.getAttribute('src');
      expect(source).toBe(await missing.locator(fallbackIcon).getAttribute('src'));
      await expect(missing.getByRole('button')).toHaveCount(0);
      const after = await stableBox(failed);
      expect([after.width, after.height]).toEqual([before.width, before.height]);
      await expect.poll(() => photo.locator('img').evaluateAll(images => images.some(image => image.naturalWidth === 8 && image.naturalHeight === 8 && image.src.startsWith('blob:')))).toBe(true);
      await container.screenshot({ path: info.outputPath(screenshot) });
      return source;
    }

    try {
      await page.goto('/#/pages/home/index');
      const card = page.locator('[aria-label="设备首页卡片"]');
      const thumbnail = ({ name }) => card.locator(`.summary-cover[aria-label="${name}图片"]`);
      const homeIcon = await checkFallback(card, thumbnail(failedDevice), thumbnail(noPhotoDevice), thumbnail(withPhotoDevice), '正在加载图片', 'home-device-fallback.png');
      await expect(card.getByRole('button', { name: /^重试.*图片$/ })).toHaveCount(0);
      expect(failedDownloads).toBe(1);
      pending = gate();
      await card.getByRole('button', { name: '查看设备', exact: true }).click();
      await expect(page).toHaveURL(/\/pages\/goods\/devices$/);
      const active = page.locator('.device-page-active');
      const media = ({ name }) => active.locator('.goods-card').filter({ has: page.getByText(name, { exact: true }) }).locator('.goods-media');
      const listIcon = await checkFallback(active, media(failedDevice), media(noPhotoDevice), media(withPhotoDevice), '正在加载设备图片', 'device-list-fallback.png');
      expect(homeIcon).toBe(listIcon);
      const renderedIcon = Buffer.from(homeIcon.split(',')[1], 'base64').toString('utf8');
      expect(renderedIcon).toContain(icons[tabletType.icon].body.replaceAll('currentColor', tabletType.color));
      const failed = media(failedDevice);
      const retry = failed.getByRole('button', { name: '重试设备图片', exact: true });
      await expect(retry).toBeEnabled();
      expect(failedDownloads).toBe(2);
      const before = await stableBox(failed);
      const button = await stableBox(retry);
      const icon = await stableBox(failed.locator(fallbackIcon));
      expect(button.width).toBeGreaterThanOrEqual(spacing.controlMin);
      expect(button.height).toBeGreaterThanOrEqual(spacing.controlMin);
      expect(icon.y + icon.height / 2).toBeCloseTo(before.y + before.height / 2, 0);
      expect(icon.x + icon.width / 2).toBeCloseTo(before.x + before.width / 2, 0);
      pending = gate();
      recovered = true;
      await retry.click();
      await expect(failed.getByRole('status', { name: '正在加载设备图片' })).toBeVisible();
      await expect(retry).toHaveCount(0);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page).toHaveURL(/\/pages\/goods\/devices$/);
      pending.release();
      const preview = failed.getByRole('button', { name: '预览模拟平板照片', exact: true });
      await expect(preview).toBeEnabled();
      expect(await stableBox(failed)).toEqual(before);
      const url = await preview.locator('img').getAttribute('src');
      await page.getByRole('button', { name: '平板电脑', exact: true }).click();
      await expect(page.getByRole('button', { name: '平板电脑', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(preview).toBeEnabled();
      await expect(preview.locator('img')).toHaveAttribute('src', url);
      expect(failedDownloads).toBe(3);
      expect(otherDownloads).toBe(1);
    } finally { pending.release(); }
  });
}
for (const width of [390, 820, 1440]) for (const theme of ['light', 'dark']) {
  test(`设备字典慢响应不阻塞表单，失败重试保留输入 ${width} ${theme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'device-loading-fixture'));
    const pending = gate(); let failed = true;
    apiMock({ ...fixtures(), 'GET /api/userDictType/getByDictType': async request => {
      expect(new URL(request.url()).searchParams.get('dictType')).toBe('device_type');
      await pending.promise;
      return failed ? { json: { code: 1, message: '模拟字典失败' } } : ok(types);
    } });
    try {
      await page.goto('/#/pages/home/index');
      await page.getByRole('button', { name: '查看' + device.name, exact: true }).click();
      const editor = page.getByRole('region', { name: '编辑设备', exact: true });
      const name = editor.getByRole('textbox', { name: '名称', exact: true });
      const type = editor.getByRole('button', { name: '选择设备类型', exact: true });
      const surface = theme === 'dark' ? 'rgb(39, 42, 48)' : 'rgb(242, 244, 247)';
      await expect(name).toHaveValue(device.name);
      await expectAnnouncementOnly(editor.getByRole('status', { name: '正在加载设备选项', exact: true }));
      await expect(type).toHaveCSS('background-color', surface);
      await name.fill('字典加载期间输入的名称');
      await expect(editor.getByRole('button', { name: '保存', exact: true })).toBeDisabled();
      // 等待真实开场动画结束后比较状态切换的布局，不关闭动画或固定 sleep。
      await editor.evaluate(async el => { await Promise.all(el.getAnimations().map(animation => animation.finished)); });
      const before = await stableBox(editor);
      await page.screenshot({ path: info.outputPath('options-loading.png') });
      pending.release();
      await editor.getByRole('button', { name: '重试设备选项', exact: true }).click({ trial: true });
      await expect(name).toHaveValue('字典加载期间输入的名称');
      failed = false;
      await editor.getByRole('button', { name: '重试设备选项', exact: true }).click();
      await expect(editor.getByRole('button', { name: '保存', exact: true })).toBeEnabled();
      await expect(type).toHaveCSS('background-color', surface);
      await expect(name).toHaveValue('字典加载期间输入的名称');
      expect(Math.abs((await stableBox(editor)).height - before.height)).toBeLessThan(2);
      await page.screenshot({ path: info.outputPath('options-ready.png') });
      await editor.getByRole('button', { name: '取消', exact: true }).click();
      await expect(editor).toHaveCount(0);
    } finally { pending.release(); }
  });
}
test('设备清空退役日只提交变更字段，返回后显示其他端更新的价格', async ({ page, apiMock }) => {
  const record = { ...device, purchaseDate: '2026-01-01', endDate: '2026-03-01' };
  let body;
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'device-patch-fixture'));
  apiMock({
    ...fixtures(),
    'GET /api/device/query': () => ok({ items: [record], total: 1 }),
    'GET /api/device/statistics': () => ok(deviceStatistics([record])),
    ['PUT /api/device/' + id]: request => {
      body = request.postDataJSON();
      Object.assign(record, body);
      return ok(true);
    },
  });
  await page.goto('/#/pages/goods/devices');
  await page.getByRole('button', { name: '编辑设备', exact: true }).click();
  const editor = page.getByRole('region', { name: '编辑设备', exact: true });
  await editor.getByRole('button', { name: '退役日期', exact: true }).click();
  record.purchasePrice = 245;
  const calendar = page.getByRole('dialog', { name: '退役日期日历', exact: true });
  await expect(calendar).toBeVisible();
  await expect(calendar.getByText('退役日期', { exact: true })).toHaveCount(0);
  await calendar.getByRole('button', { name: '清除', exact: true }).click();
  await editor.getByRole('button', { name: '保存', exact: true }).click();
  await expect(editor).toHaveCount(0);
  expect(body).toEqual({ endDate: null });
  await expect(page.locator('.device-page-active .goods-price')).toHaveText('¥ 245');
});

test('设备列表编辑复用字典，不重复请求', async ({ page, apiMock }) => {
  let calls = 0;
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'device-list-fixture'));
  apiMock({ ...fixtures(), 'GET /api/userDictType/getByDictType': () => { calls++; return ok(types); } });
  await page.goto('/#/pages/goods/devices');
  await page.getByRole('button', { name: '编辑设备', exact: true }).click();
  const editor = page.getByRole('region', { name: '编辑设备', exact: true });
  await expect(editor.getByRole('textbox', { name: '名称', exact: true })).toHaveValue(device.name);
  await expect(editor.getByRole('button', { name: '保存', exact: true })).toBeEnabled();
  await editor.getByRole('button', { name: '取消', exact: true }).click();
  await expect(editor).toHaveCount(0);
  expect(calls).toBe(1);
});
for (const width of [390, 768, 1440]) for (const colorScheme of ['light', 'dark']) {
  test(`设备搜索点外收起并保留分类点击 ${width} ${colorScheme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'device-search-fixture'));
    const phone = { ...device, id: '82', type: '82', name: '模拟手机设备', spec: '模拟手机配置' };
    apiMock({
      ...fixtures(),
      'GET /api/device/query': request => {
        const params = new URL(request.url()).searchParams;
        const term = params.get('keyword') || '';
        const type = params.get('type');
        const items = [device, phone].filter(item => (!type || type === item.type) &&
          [item.name, item.spec, item.remark].some(value => value.includes(term)));
        return ok({ items, total: items.length });
      },
      'GET /api/device/statistics': request => ok(deviceStatistics([device, phone], new URL(request.url()).searchParams.get('keyword') || '')),
      'GET /api/userDictType/getByDictType': ok({
        dictDetailList: [...types.dictDetailList, { id: '82', dictLabel: '模拟手机' }],
      }),
    });
    await page.goto('/#/pages/goods/devices');
    const pager = page.locator('.device-pager');
    const activePage = page.locator('.device-page-active');
    const toggle = page.getByRole('button', { name: '展开搜索', exact: true });
    const search = page.getByRole('searchbox', { name: '搜索设备', exact: true });
    await expect(activePage.getByText(device.name, { exact: true })).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(search).toHaveCount(0);
    const before = await stableBox(pager);

    await toggle.click();
    await expect(search).toBeFocused();
    await waitForMotion(page);
    const expanded = await stableBox(pager);
    expect(expanded.y).toBeGreaterThan(before.y);
    expect(Math.abs(expanded.y + expanded.height - before.y - before.height)).toBeLessThan(2);
    await page.screenshot({ path: info.outputPath('device-search-open.png') });
    await search.click();
    await search.fill('模拟配置和容量');
    await expect(activePage.getByText(phone.name, { exact: true })).toHaveCount(0);

    const phoneTab = page.getByRole('button', { name: '模拟手机', exact: true });
    await phoneTab.click();
    await expect(phoneTab).toHaveAttribute('aria-pressed', 'true');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(search).toHaveCount(0);
    await expect(activePage.getByText(phone.name, { exact: true })).toBeVisible();
    await waitForMotion(page);
    const collapsed = await stableBox(pager);
    expect(Math.abs(collapsed.y - before.y)).toBeLessThan(2);
    expect(Math.abs(collapsed.height - before.height)).toBeLessThan(2);
    await page.screenshot({ path: info.outputPath('device-search-closed.png') });
  });
}
for (const width of [390, 768, 1440]) for (const colorScheme of ['light', 'dark']) {
  test(`设备下拉只显示顶部刷新提示，重试保留列表 ${width} ${colorScheme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'device-refresh-fixture'));
    const items = colorScheme === 'light' || width === 390
      ? [device, { ...device, id: '82', name: '模拟平板设备' }]
      : width === 768 ? [device] : [];
    let hold = gate(), fail = false;
    apiMock({
      ...fixtures(),
      'GET /api/device/query': async () => {
        await hold.promise;
        return fail ? { json: { code: 1, message: '模拟设备刷新失败' } } : ok({ items, total: items.length });
      },
      'GET /api/device/statistics': ok(deviceStatistics(items)),
    });
    try {
      await page.goto('/#/pages/goods/devices');
      const active = page.locator('.device-page-active');
      const content = items.length ? active.getByText(device.name, { exact: true }) : active.getByText('暂无记录', { exact: true });
      const scroller = '.category-pager-scroll:has(.device-page-active)';
      const nativeIndicator = page.locator(scroller).locator('.uni-scroll-view-refresher');
      const progress = page.getByRole('status', { name: '正在更新设备', exact: true });
      await expect(active.getByRole('status', { name: '正在加载总资产' })).toBeVisible();
      hold.release();
      await expect(content).toBeVisible();
      const geometry = () => active.evaluate(el => {
        const metrics = el.querySelector('.metrics').getBoundingClientRect();
        const list = el.querySelector('.page-state').getBoundingClientRect();
        return [metrics.height, list.top - metrics.top, list.height];
      });
      const before = await geometry();
      hold = gate();
      fail = true;
      await pullDown(page, scroller);
      await expect(active).toHaveAttribute('aria-busy', 'true');
      await expect(nativeIndicator).toBeVisible();
      await expect(active.locator('.loading-indicator, .content-skeleton')).toHaveCount(0);
      await expect(progress).toHaveCount(0);
      await expect(content).toBeVisible();
      expect(await geometry()).toEqual(before);
      await page.screenshot({ path: info.outputPath('device-pull-refresh.png') });
      hold.release();
      await expect(active.getByRole('alert')).toHaveAccessibleName('更新失败：模拟设备刷新失败');
      await expect(nativeIndicator).toHaveCSS('height', '0px');
      hold = gate();
      fail = false;
      await active.getByRole('button', { name: '重试', exact: true }).click();
      await expect(progress).toBeVisible();
      await expect(content).toBeVisible();
      expect(await geometry()).toEqual(before);
      await page.screenshot({ path: info.outputPath('device-retry.png') });
      hold.release();
      await expect(active).toHaveAttribute('aria-busy', 'false');
      await expect(progress).toHaveCount(0);
      await expect(active.getByRole('alert')).toHaveCount(0);
    } finally { hold.release(); }
  });
}
test('详情慢请求显示表单骨架，关闭后旧响应不重开，减少动态效果不缩放', async ({ page, apiMock }, info) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'device-detail-fixture'));
  const pending = gate();
  apiMock({ ...fixtures(), ['GET /api/device/' + id]: async () => { await pending.promise; return ok(device); } });
  try {
    await page.goto('/#/pages/home/index');
    await page.getByRole('button', { name: '查看' + device.name, exact: true }).click();
    const editor = page.getByRole('region', { name: '编辑设备', exact: true });
    await expect(editor.getByRole('status', { name: '正在加载设备详情', exact: true })).toBeVisible();
    expect(await editor.evaluate(el => getComputedStyle(el).animationName)).toBe('none');
    await expect(editor.locator('.form-skeleton-line').first()).toHaveCSS('animation-name', 'none');
    await page.screenshot({ path: info.outputPath('detail-skeleton.png') });
    await editor.getByRole('button', { name: '返回', exact: true }).click();
    const response = page.waitForResponse(r => new URL(r.url()).pathname === '/api/device/' + id);
    pending.release();
    await (await response).finished();
    await expect(editor).toHaveCount(0);
    await page.getByRole('button', { name: '查看' + device.name, exact: true }).click();
    await expect(editor.getByRole('textbox', { name: '名称', exact: true })).toHaveValue(device.name);
  } finally { pending.release(); }
});

for (const width of [390, 768, 1440]) for (const colorScheme of ['light', 'dark']) {
  test(`设备类型按图标选择，默认图片跟随类型且不上传 ${width} ${colorScheme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'device-type-fixture'));
    const phone = { id: '81', dictLabel: '手机', icon: 'svg:device-smartphone', color: '#427bea' };
    const tablet = { id: '9223372036854775806', dictLabel: '平板电脑', icon: 'svg:ipad', color: '#6381a1' };
    const dictDetailList = [
      phone, { id: '82', dictLabel: '电脑', icon: 'svg:device-laptop' }, tablet,
      { id: '83', dictLabel: '手表', icon: 'solar:watch-round-line-duotone' },
      { id: '84', dictLabel: '显示器', icon: 'svg:device-monitor' },
      { id: '85', dictLabel: '鼠标', icon: 'solar:mouse-line-duotone' },
      { id: '86', dictLabel: '键盘', icon: 'solar:keyboard-line-duotone' },
      { id: '87', dictLabel: '耳机', icon: 'solar:headphones-round-sound-line-duotone' },
      { id: '88', dictLabel: '相机', icon: 'solar:camera-line-duotone' },
      { id: '89', dictLabel: '音箱', icon: 'solar:speaker-minimalistic-line-duotone' },
      { id: '90', dictLabel: '游戏手柄', icon: 'solar:gamepad-line-duotone' },
      { id: '91', dictLabel: '其他' },
    ];
    let saved;
    apiMock({
      ...fixtures(),
      'GET /api/userDictType/getByDictType': ok({ dictDetailList }),
      'POST /api/device': request => { saved = request.postDataJSON(); return ok(true); },
    });
    await page.goto('/#/pages/goods/devices');
    await page.getByRole('button', { name: '新增设备', exact: true }).click();
    const editor = page.getByRole('region', { name: '新增', exact: true });
    const trigger = editor.getByRole('button', { name: '选择设备类型', exact: true });
    const preview = editor.locator('.attachment-fallback .category-icon-image img');
    const picker = page.getByRole('dialog', { name: '选择设备类型', exact: true });
    await expect(editor.locator('.navigation-title')).toHaveText('新增');
    await expect(trigger).toHaveText(phone.dictLabel);
    const initial = await preview.getAttribute('src');
    await trigger.click();
    await expect(picker.getByRole('button', { name: phone.dictLabel })).toHaveAttribute('aria-pressed', 'true');
    await expect(picker.locator('.category-option .category-icon-image img')).toHaveCount(dictDetailList.filter(item => item.icon).length);
    const laptop = picker.getByRole('button', { name: '电脑', exact: true });
    const laptopIcon = await laptop.locator('img').getAttribute('src');
    expect(Buffer.from(laptopIcon.split(',')[1], 'base64').toString()).toContain(icons['svg:device-laptop'].body.replaceAll('currentColor', '#000000'));
    await expect(laptop.locator('.category-icon')).toHaveCSS('background-color', colorScheme === 'dark' ? 'rgb(128, 128, 128)' : 'rgba(0, 0, 0, 0)');
    const plain = picker.getByRole('button', { name: '其他', exact: true });
    await expect(plain).toHaveText('其他');
    await expect(plain.locator('.category-icon')).toHaveCount(0);
    await waitForMotion(page);
    const positions = await picker.evaluate(panel =>
      Array.from(panel.querySelectorAll('.category-option'), item => item.getBoundingClientRect().top));
    expect(new Set(positions.slice(0, 4)).size).toBe(1);
    expect(positions[4]).toBeGreaterThan(positions[0]);
    await page.screenshot({ path: info.outputPath('device-types.png') });
    await picker.getByRole('textbox', { name: '搜索设备类型' }).fill(tablet.dictLabel);
    await expect(picker.getByRole('button', { name: phone.dictLabel, exact: true })).toHaveCount(0);
    await picker.getByRole('button', { name: '关闭', exact: true }).click();
    await expect(picker).toHaveCount(0);
    await expect(trigger).toHaveText(phone.dictLabel);
    await trigger.click();
    await expect(picker.getByRole('textbox', { name: '搜索设备类型' })).toHaveValue('');
    const option = picker.getByRole('button', { name: tablet.dictLabel, exact: true });
    const selected = await option.locator('img').getAttribute('src');
    expect(selected).not.toBe(initial);
    expect(Buffer.from(selected.split(',')[1], 'base64').toString()).toContain(icons[tablet.icon].body.replaceAll('currentColor', tablet.color));
    await option.click();
    await expect(picker).toHaveCount(0);
    await expect(trigger).toHaveText(tablet.dictLabel);
    await expect(trigger.locator('img').first()).toHaveAttribute('src', selected);
    await expect(preview).toHaveAttribute('src', selected);
    await expect(editor.getByRole('button', { name: '移除附件' })).toHaveCount(0);
    await waitForMotion(page);
    await page.screenshot({ path: info.outputPath('device-default.png') });
    await editor.getByRole('textbox', { name: '名称', exact: true }).fill('模拟平板');
    await editor.getByRole('button', { name: '保存', exact: true }).click();
    await expect(editor).toHaveCount(0);
    expect(saved).toMatchObject({ name: '模拟平板', type: tablet.id, fileId: null });
  });
}

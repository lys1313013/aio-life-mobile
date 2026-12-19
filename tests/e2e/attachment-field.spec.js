const { test, expect } = require('./support/test');
const { stableBox } = require('./support/geometry');
const { deviceStatistics } = require('./support/device-statistics');
const { setup, id } = require('./qa-records-fixtures');
const fs = require('node:fs');
const path = require('node:path');
const image = fs.readFileSync(path.join(__dirname, '../../src/static/book.png'));
const fileId = 'b3863ef5-d24e-4120-964e-9cc49f01c879';
const uploadedId = 'b3863ef5-d24e-4120-964e-9cc49f01c880';
const ok = data => ({ json: { code: 0, message: null, data } });
const gate = () => {
  let release;
  const promise = new Promise(resolve => { release = resolve; });
  return { promise, release };
};

async function device(page) {
  const state = await setup(page);
  state.devices[0].fileId = fileId;
  state.devices[0].remark = '模拟较长的设备备注，用于检查编辑弹窗内部滚动及底部操作栏。';
  await page.route('**/api/file/preview/*', route => {
    expect(route.request().headers().authorization).toBe('Bearer records-fixture');
    return route.fulfill({ contentType: 'image/png', body: image });
  });
  await page.goto('/#/pages/goods/devices');
  await expect(page.locator('.device-page-active .goods-photo img')).toHaveJSProperty('naturalWidth', 72);
  return state;
}

for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
  test(`单图附件缩略图和 loading 高度 ${width} ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ colorScheme: theme });
    const state = await device(page);
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    await page.route('**/api/file/preview/' + fileId, async route => {
      await pending;
      await route.fulfill({ contentType: 'image/png', body: image });
    });
    await page.getByRole('button', { name: '编辑设备', exact: true }).click();
    const editor = page.locator('.record-edit-page');
    await expect(editor.locator('.navigation-title')).toHaveCount(0);
    await expect(editor.getByRole('button', { name: '返回', exact: true })).toBeVisible();
    await expect(editor.getByRole('button', { name: '关闭', exact: true })).toHaveCount(0);
    await expect(editor.locator('.device-editor-header')).toHaveCount(0);
    await expect(editor.getByRole('button', { name: '添加文件', exact: true })).toHaveCount(0);
    await expect(editor.getByRole('button', { name: '添加图片', exact: true })).toHaveCount(0);
    const tile = editor.locator('.attachment-tile');
    const replace = editor.getByRole('button', { name: '更换图片', exact: true });
    await expect(tile.getByRole('status')).toBeVisible();
    await expect(replace).toBeEnabled();
    await expect(replace).toHaveText('更换');
    const removeBadge = tile.locator('.attachment-remove-badge');
    await expect(removeBadge).toHaveCSS('background-color', /^rgba\(.+, 0\.65\)$/);
    await expect(removeBadge).toHaveCSS('box-shadow', 'none');
    await editor.evaluate(async element => { await Promise.all(element.getAnimations().map(animation => animation.finished)); });
    const before = await stableBox(tile);
    const replaceBox = await stableBox(replace);
    expect(replaceBox.x).toBeGreaterThanOrEqual(before.x + before.width);
    expect(replaceBox.width).toBeGreaterThanOrEqual(44);
    expect(replaceBox.height).toBeGreaterThanOrEqual(44);
    const actionsBefore = await stableBox(editor.locator('.form-actions'));
    release();
    await expect(tile.locator('.attachment-image img')).toHaveJSProperty('naturalWidth', 72);
    await expect(tile.getByRole('status')).toHaveCount(0);
    const after = await stableBox(tile);
    const actionsAfter = await stableBox(editor.locator('.form-actions'));
    expect(after.height).toBe(before.height);
    expect(Math.abs(actionsAfter.y - actionsBefore.y)).toBeLessThan(2);
    await editor.getByRole('button', { name: '保存', exact: true }).scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`device-${width}-${theme}.png`) });
    await editor.getByRole('button', { name: '移除附件', exact: true }).click();
    await expect(tile.locator('.attachment-image')).toHaveCount(0);
    await expect(tile.locator('.category-icon-image')).toBeVisible();
    await expect(replace).toBeVisible();
    expect((await stableBox(tile)).height).toBe(before.height);
    await expect(editor.locator('.attachment-field [role=button]')).toHaveCount(1);
    await page.screenshot({ path: info.outputPath(`add-image-${width}-${theme}.png`) });
    await editor.getByRole('button', { name: '保存', exact: true }).click();
    await expect(editor).toHaveCount(0);
    expect(state.writes.at(-1).body).toEqual({ fileId: null });
  });
}

for (const [scenario, width, colorScheme] of [['下载失败', 390, 'light'], ['解码失败', 768, 'dark'], ['请求未完成', 1440, 'light'], ['失败后保留旧图', 1440, 'dark']]) {
  test(`设备旧图${scenario}时的上传和保存 ${width} ${colorScheme}`, async ({ page, apiMock }, info) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ colorScheme });
    await page.addInitScript(() => localStorage.setItem('aio-life-mobile.access-token.v1', 'device-replace-fixture'));
    const record = { id, name: '模拟设备', type: '81', status: '1', remark: '原设备备注', fileId };
    const oldPreview = '/api/file/preview/' + fileId;
    const pendingPreview = gate();
    const pendingUpload = gate();
    let uploads = 0, saved;
    apiMock({
      'GET /api/user/info': ok({ id: '1', nickname: '模拟用户', roles: [] }),
      'GET /api/auth/secondary-lock/menus': ok([]),
      'GET /api/menu/visuals': ok({ menus: [], cards: {}, bindingRequiredPaths: [] }),
      ['GET /api/device/' + id]: ok(record),
      'GET /api/device/query': () => ok({ items: [record], total: 1 }),
      'GET /api/device/statistics': () => ok(deviceStatistics([record])),
      'GET /api/userDictType/getByDictType': ok({ dictDetailList: [{ id: '81', dictLabel: '模拟类型' }, { id: '82', dictLabel: '电脑', icon: 'svg:device-laptop' }] }),
      'GET /api/sysDictType/getByDictType': ok({ dictDetailList: [{ value: '1', label: '使用中' }] }),
      ['GET ' + oldPreview]: async () => {
        await pendingPreview.promise;
        if (scenario === '下载失败' || scenario === '失败后保留旧图') return { status: 404 };
        return { contentType: 'image/png', body: scenario === '解码失败' ? 'invalid image' : image };
      },
      ['GET /api/file/preview/' + uploadedId]: { contentType: 'image/png', body: image },
      'POST /api/file/upload': async request => {
        expect(request.headers().authorization).toBe('Bearer device-replace-fixture');
        expect(request.postDataBuffer().includes(Buffer.from('device_cover'))).toBe(true);
        if (++uploads === 1) return { json: { code: 1, message: '模拟上传失败', data: null } };
        await pendingUpload.promise;
        return ok({ id: uploadedId, fileName: '新设备图片.png', fileType: 'image/png' });
      },
      ['PUT /api/device/' + id]: request => {
        saved = request.postDataJSON();
        Object.assign(record, saved);
        return ok(true);
      },
    });
    try {
      await page.goto('/#/pages/goods/device-edit?id=' + id);
      const editor = page.locator('.record-edit-page[aria-label="编辑设备"]');
      const attachments = editor.locator('.attachment-field');
      const tile = attachments.locator('.attachment-tile');
      const replace = attachments.getByRole('button', { name: '更换图片', exact: true });
      const save = editor.getByRole('button', { name: '保存', exact: true });
      await expect(tile.getByRole('status', { name: '正在加载附件图片' })).toBeVisible();
      await expect(replace).toBeEnabled();
      const initialSize = await stableBox(tile);
      const choose = async () => {
        const chooser = page.waitForEvent('filechooser');
        await replace.click();
        return chooser;
      };
      const cancelled = await choose();
      await cancelled.element().dispatchEvent('cancel');
      await expect(replace).toBeEnabled();
      await expect(attachments.getByRole('alert')).toHaveCount(0);
      if (scenario !== '请求未完成') {
        pendingPreview.release();
        await expect(tile.getByText('加载失败', { exact: true })).toBeVisible();
        await expect(tile.getByRole('button', { name: '重试图片', exact: true })).toHaveCount(0);
        await attachments.screenshot({ path: info.outputPath('preview-failed.png') });
      }
      if (scenario === '失败后保留旧图') {
        await editor.getByRole('textbox', { name: '名称', exact: true }).fill('只修改设备名称');
        await save.click();
        await expect(editor).toHaveCount(0);
        expect(saved).toEqual({ name: '只修改设备名称' });
        expect(uploads).toBe(0);
        return;
      }
      const file = { name: 'fixture.png', mimeType: 'image/png', buffer: image };
      await (await choose()).setFiles(file);
      await expect(attachments.getByRole('alert')).toHaveText('模拟上传失败');
      await expect(tile).toHaveCount(1);
      await expect(replace).toBeEnabled();

      await (await choose()).setFiles(file);
      await expect(replace.getByRole('status', { name: '正在上传图片' })).toBeVisible();
      await expect(replace).toBeDisabled();
      await expect(save).toBeDisabled();
      pendingUpload.release();
      const newImage = tile.locator('.attachment-image[aria-label="新设备图片.png"] img');
      await expect(newImage).toHaveJSProperty('naturalWidth', 72);
      if (scenario === '请求未完成') {
        const oldResponse = page.waitForResponse(response => new URL(response.url()).pathname === oldPreview);
        pendingPreview.release();
        await (await oldResponse).finished();
      }
      await editor.getByRole('button', { name: '选择设备类型', exact: true }).click();
      const picker = page.getByRole('dialog', { name: '选择设备类型', exact: true });
      await picker.getByRole('button', { name: '电脑', exact: true }).click();
      await expect(picker).toHaveCount(0);
      await expect(newImage).toBeVisible();
      const uploadedSize = await stableBox(tile);
      expect([uploadedSize.width, uploadedSize.height]).toEqual([initialSize.width, initialSize.height]);
      await attachments.screenshot({ path: info.outputPath('replacement.png') });
      await tile.getByRole('button', { name: '预览附件', exact: true }).click();
      const preview = page.locator('uni-page[data-page="uni:previewImage"]');
      await expect(preview).toBeVisible();
      expect(await preview.evaluate(node => Number(getComputedStyle(node).zIndex))).toBeGreaterThan(1100);
      await preview.click();
      await expect(preview).toHaveCount(0);
      await save.click();
      await expect(editor).toHaveCount(0);
      expect(saved).toEqual({ type: '82', fileId: uploadedId });
      expect(record.remark).toBe('原设备备注');
      expect(uploads).toBe(2);
    } finally {
      pendingPreview.release();
      pendingUpload.release();
    }
  });
}

test('公共附件组件识别 MIME 与扩展名，多图片和文档在只读详情中正确展示', async ({ page }, info) => {
  await setup(page);
  await page.route('**/api/feedback/my/' + id, route => route.fulfill({ json: { code: 0, data: {
    id, title: '模拟反馈', content: '模拟反馈正文', status: 'PENDING', comments: [], files: [
      { id: fileId, fileName: '没有扩展名的图片', fileType: 'image/png' },
      { id: 'b3863ef5-d24e-4120-964e-9cc49f01c881', fileName: '模拟照片.JPG' },
      { id: 'b3863ef5-d24e-4120-964e-9cc49f01c882', fileName: '模拟很长的附件名称用于验证文档文件名换行布局和预览入口.pdf', fileType: 'application/pdf' },
    ],
  } } }));
  await page.route('**/api/file/preview/*', route => route.fulfill({ contentType: 'image/png', body: image }));
  await page.goto('/#/pages/records/feedback');
  await page.getByRole('button', { name: '反馈详情', exact: true }).click();
  const detail = page.getByRole('dialog', { name: '反馈详情', exact: true });
  const attachments = detail.locator('.attachment-field').first();
  await expect(attachments.locator('.attachment-tile')).toHaveCount(2);
  await expect(attachments.locator('.attachment-image img').first()).toHaveJSProperty('naturalWidth', 72);
  await expect(attachments.locator('.attachment-document')).toHaveCount(1);
  await expect(attachments.getByRole('button', { name: '移除附件', exact: true })).toHaveCount(0);
  await expect(attachments.getByRole('button', { name: '添加图片', exact: true })).toHaveCount(0);
  await expect(detail.getByRole('button', { name: '添加文件', exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('shared-attachments.png') });
});


test('设备取消选择和上传失败保留类型图标，上传期间禁止重复操作', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 1000 });
  await setup(page);
  await page.goto('/#/pages/goods/devices');
  await page.getByRole('button', { name: '新增设备', exact: true }).click();
  const editor = page.locator('.record-edit-page');
  await expect(editor.locator('.navigation-title')).toHaveText('新增');
  const attachments = editor.locator('.attachment-field');
  const replace = attachments.getByRole('button', { name: '更换图片', exact: true });
  const fallback = attachments.locator('.attachment-fallback .category-icon-image');
  await expect(fallback).toBeVisible();
  const chooserPromise = page.waitForEvent('filechooser');
  await replace.click();
  const chooser = await chooserPromise;
  await chooser.element().dispatchEvent('cancel');
  await expect(replace).toBeEnabled();
  await expect(attachments.getByRole('alert')).toHaveCount(0);
  await expect(attachments.locator('[role=button]')).toHaveCount(1);
  let uploads = 0, release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route('**/api/file/upload', async route => {
    uploads++;
    if (uploads === 1) return route.fulfill({ status: 500, body: 'fixture failure' });
    await pending;
    return route.fulfill({ json: { code: 0, data: { id: uploadedId, fileName: '模拟图片.png', fileType: 'image/png' } } });
  });
  await page.route('**/api/file/preview/*', route => route.fulfill({ contentType: 'image/png', body: image }));
  async function selectImage() {
    const selected = page.waitForEvent('filechooser');
    await replace.click();
    await (await selected).setFiles({ name: 'fixture.png', mimeType: 'image/png', buffer: image });
  }
  const before = await attachments.boundingBox();
  await selectImage();
  await expect(attachments.getByRole('alert')).toHaveText('上传失败，请重试');
  await expect(fallback).toBeVisible();
  await expect(attachments.locator('[role=button]')).toHaveCount(1);
  await selectImage();
  await expect(replace).toBeDisabled();
  await expect(replace.getByRole('status')).toBeVisible();
  await expect(editor.getByRole('button', { name: '保存', exact: true })).toBeDisabled();
  release();
  await expect(attachments.locator('.attachment-image img')).toHaveJSProperty('naturalWidth', 72);
  await expect(fallback).toHaveCount(0);
  await expect(replace).toBeEnabled();
  expect((await attachments.boundingBox()).height).toBe(before.height);
  expect(uploads).toBe(2);
});

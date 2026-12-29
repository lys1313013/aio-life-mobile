import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { transformSync } from 'esbuild';
import { computed, effectScope, nextTick, reactive, ref, shallowRef, watch } from 'vue';

const require = createRequire(import.meta.url);
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess');
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js');
const oldId = '11111111-1111-4111-8111-111111111111';
const newId = '22222222-2222-4222-8222-222222222222';
const tick = () => new Promise(resolve => setImmediate(resolve));

// 使用真实编辑页、请求作用域、附件服务和衣物保存契约，仅替换平台 I/O。
function load(path, dependencies, names) {
  const context = initScopedPreContext('mp-weixin', {}, undefined, true).preUVueContext;
  let source = readFileSync(new URL('../src/' + path, import.meta.url), 'utf8');
  if (path.endsWith('.uvue')) source = source.split('<script setup lang="ts">')[1].split('</script>')[0];
  source = preprocess(source, context, { type: 'js' }).replace(/^import .*$/gm, '').replace(/^export /gm, '');
  const code = transformSync(source, { loader: 'ts' }).code;
  Object.assign(dependencies, new Function(...Object.keys(dependencies), code + '\nreturn { ' + names + ' };')(...Object.values(dependencies)));
}

async function fixture(t, editing = false, fields = {}) {
  const effects = effectScope();
  t.after(() => effects.stop());
  const hooks = { show: [], hide: [], unload: [] };
  const fire = event => hooks[event].forEach(fn => fn());
  const pages = [{ route: 'pages/goods/wardrobe-edit' }];
  const session = reactive({ token: 'fixture-owner' });
  const temporary = [], removed = [], choices = [], uploads = [], writes = [], previews = [];
  const row = { id: '9223372036854775807', name: '模拟衬衣', fileId: oldId, ...fields };
  const access = { expired: false, write: null };
  const env = {
    computed, ref, shallowRef, watch, nextTick, session, provide() {}, getCurrentInstance: () => ({ uid: 9 }), getCurrentPages: () => pages,
    currentPageAccess: () => access, unlockNavigationRevision: () => 0,
    onShow: fn => hooks.show.push(fn), onHide: fn => hooks.hide.push(fn),
    onLoad: fn => fn(editing ? { id: row.id } : {}), onBackPress() {},
    onUnmounted: fn => hooks.unload.push(fn), onUnload: fn => hooks.unload.push(fn),
    leaveRecordEditor() {}, takeRecordEditorSource: () => null, apiUrl: path => '/api' + path,
    uni: {
      env: { USER_DATA_PATH: 'wxfile://usr' },
      base64ToArrayBuffer: data => Buffer.from(data, 'base64'),
      getFileSystemManager: () => ({
        writeFile(file) { temporary.push(file.filePath); file.success(); },
        unlink(file) { removed.push(file.filePath); },
      }),
      createCanvasContextAsync(options) {
        options.success({
          createImage: () => ({ set src(path) { this.onload(); } }),
          getContext: () => ({ canvas: {}, fillRect() {}, drawImage() {} }),
          toDataURL: () => 'data:image/jpeg;base64,ZmFrZQ==',
        });
      },
      chooseMedia: options => choices.push(options),
      uploadFile: options => uploads.push(options),
      downloadFile(options) { previews.push(options.url); options.success({ statusCode: 200, tempFilePath: 'wxfile://tmp/preview.jpg' }); },
    },
    async request(path, method, body) {
      if (method) { writes.push({ path, method, body }); return access.write && method !== 'DELETE' ? access.write() : true; }
      if (path === '/wardrobe/categories') return [];
      if (path === '/wardrobe/items/' + row.id) return row;
      throw Error('未声明接口 ' + path);
    },
  };
  load('services/contract.ts', env, 'isAttachmentKey, readResponse');
  load('services/form-required.ts', env, 'missingRequired');
  load('services/item-rating.ts', env, 'itemRating');
  load('services/image-path.ts', env, 'privateImagePath, publicImageUrl, isSharedCoverPath');
  load('services/native-files.ts', env, 'fileSelectionError');
  load('services/get-retry.ts', env, 'getRetryDelay, isServerFailure, transportFailure');
  load('services/attachments.ts', env, 'chooseAndUploadAttachment, uploadAttachment, authFileUrl');
  load('services/use-image-source.ts', env, 'useImageSource');
  load('services/records/page-scope.ts', env, 'createRecordScope');
  load('pages/goods/services/wardrobe/photo.ts', env, 'renderPhoto, prepareCrop, releasePhoto, useDraftPhoto, placePhoto');
  load('services/photo/preview.ts', env, 'usePhotoPreview');
  const wardrobe = { ...env };
  load('services/api-payload.ts', wardrobe, 'changedFields');
  load('pages/goods/services/wardrobe/contract.ts', wardrobe, 'seasons, itemPayload, flattenCategories, id');
  load('pages/goods/services/wardrobe/index.ts', wardrobe, 'itemDetail, createWardrobeCategoryLoader, saveItem');
  const { itemDetail, itemPayload, createWardrobeCategoryLoader, saveItem } = wardrobe;
  Object.assign(env, { itemDetail, itemPayload, createWardrobeCategoryLoader, saveItem });
  effects.run(() => load('pages/goods/wardrobe-edit.uvue', env, 'form, formError, preparing, upload, save, photo, retryUpload, removePhoto, photoSource, confirmCrop, closeCrop, cropSource, cropError, openPhoto, preview, liftedPhoto, backFromPhoto'));
  fire('show'); await tick();
  env.form.value.name = '未保存的衣名';
  const path = 'wxfile://tmp/fixture.jpg';
  const select = () => choices.at(-1).success({ tempFiles: [{ tempFilePath: path }] });
  const succeed = (id = newId) => uploads.at(-1).success({ statusCode: 200, data: JSON.stringify({ code: 0, message: null, data: { id } }) });
  const confirm = () => env.confirmCrop(env.placePhoto(1, 1, 0, 0));
  return { ...env, confirm, temporary, removed, fire, pages, choices, uploads, writes, previews, select, succeed, access, path };
}

test('衣橱预览轻触空白即使没有后续 click 也收起，拖动、取消和照片内触摸不误关', t => {
  const env = { ref, onUnmounted: fn => t.after(fn) };
  load('services/photo/geometry.ts', env, 'centered, zoomPhoto');
  load('services/photo/gestures.ts', env, 'usePhotoGestures');
  let closed = 0;
  const gestures = env.usePhotoGestures(
    () => ({ left: 12, top: 200, width: 366, height: 366 }),
    () => ({ width: 390, height: 800 }), () => !closed, () => { closed++; },
  );
  const touch = y => ({ clientX: 195, clientY: y });
  const tap = (y, dy = 0, cancel = false) => {
    gestures.begin({ touches: [touch(y)] });
    if (dy) gestures.move({ touches: [touch(y + dy)] });
    gestures.end({ touches: [], changedTouches: [touch(y + dy)] }, cancel);
  };
  tap(350);
  tap(100, 45);
  tap(100, 0, true);
  gestures.toggleZoom();
  tap(100);
  gestures.toggleZoom();
  assert.equal(closed, 0);
  tap(700, 6);
  assert.equal(closed, 1);
  gestures.click({ detail: { x: 195, y: 706 } });
  assert.equal(closed, 1);
});

test('衣橱照片预览仅打开一份，返回、隐藏和换账号均清除预览', async t => {
  const f = await fixture(t, true);
  const open = () => f.openPhoto(f.photoSource.value, f.form.value.name, 'wardrobe-edit-photo');
  open();
  f.openPhoto('other.jpg', '另一件', 'other');
  assert.equal(f.preview.value.source, f.photoSource.value);
  assert.equal(f.backFromPhoto(), true);
  assert.equal(f.backFromPhoto(), false);
  open();
  f.liftedPhoto.value = f.preview.value.originId;
  f.fire('hide');
  assert.equal(f.preview.value, null);
  assert.equal(f.liftedPhoto.value, '');
  f.fire('show');
  open();
  assert.ok(f.preview.value);
  f.session.token = '';
  assert.equal(f.preview.value, null);
  assert.equal(f.previews.length, 1);
});

test('同图多个入口分别定位，来源替换和卸载仅清除自己的预览', async t => {
  const effects = effectScope();
  t.after(() => effects.stop());
  const instances = new Map(), unmount = new Map(), providers = new Map();
  let current = { uid: 1 };
  const env = {
    ref, shallowRef, watch, session: reactive({ token: 'fixture' }), onHide() {},
    provide: (key, value) => providers.set(key, value), inject: key => providers.get(key),
    getCurrentInstance: () => current, onUnmounted: fn => unmount.set(current.uid, fn),
    uni: { createSelectorQuery: () => ({
      in(proxy) { this.proxy = proxy; return this; },
      select(selector) { this.selector = selector; return this; },
      boundingClientRect(done) { done(instances.get(this.proxy)?.get(this.selector)); return this; },
      exec() {},
    }) },
  };
  load('services/photo/preview.ts', env, 'usePhotoPreview, usePhotoOrigin');
  const page = effects.run(env.usePhotoPreview);
  const mount = uid => {
    current = { uid, proxy: {} };
    const origin = env.usePhotoOrigin();
    const rect = { left: 20, top: uid * 10, width: 104, height: 104 };
    instances.set(current.proxy, new Map([['#' + origin.photoId(oldId), rect]]));
    return { origin, rect };
  };
  const body = mount(2), comment = mount(21);
  comment.origin.showPhoto('blob:same', '评论', oldId);
  body.origin.discardPhoto(oldId);
  unmount.get(2)();
  assert.deepEqual(await page.preview.value.locate(), comment.rect);
  comment.rect.top = 40;
  assert.equal((await page.preview.value.locate()).top, 40);
  comment.origin.discardPhoto(oldId);
  assert.equal(page.preview.value, null);
  comment.origin.showPhoto('blob:next', '评论', newId);
  unmount.get(21)();
  assert.equal(page.preview.value, null);
});

test('只保存首次清空的字段和显式零值，失败重试不回填旧字段', async t => {
  const f = await fixture(t, true, {
    categoryId: '9223372036854775806', season: ['秋'], rating: 5, isPinned: 1, purchasePrice: 99,
  });
  Object.assign(f.form.value, { name: '模拟衬衣', categoryId: '', rating: 0, isPinned: 0, purchasePrice: '0' });
  f.form.value.season.pop();
  f.removePhoto();
  f.access.write = () => Promise.reject(Error('模拟失败'));
  await f.save();
  f.access.write = null;
  await f.save();
  const expected = { categoryId: null, fileId: null, isPinned: 0, purchasePrice: 0, rating: 0, season: [] };
  assert.deepEqual(f.writes.map(row => row.body), [expected, expected]);
});

test('金额格式改变和相同季节不写入，清空金额单独传 null', async t => {
  const f = await fixture(t, true, { purchasePrice: 0, season: ['春'] });
  Object.assign(f.form.value, { name: '模拟衬衣', purchasePrice: '0.00', season: ['春'] });
  await f.save();
  assert.equal(f.writes.length, 0);
  f.form.value.purchasePrice = '';
  await f.save();
  assert.deepEqual(f.writes[0].body, { purchasePrice: null });
});

for (const editing of [false, true]) test(`微信衣橱${editing ? '替换' : '新增'}照片，系统选图返回同一页后显示并保存附件`, async t => {
  const f = await fixture(t, editing);
  const pending = f.upload();
  f.fire('hide'); await tick();
  assert.equal(f.preparing.value, true);
  if (editing) { f.select(); await tick(); assert.equal(f.uploads.length, 0); }
  f.fire('show');
  if (!editing) f.select();
  await tick();
  await f.upload(); await f.save();
  assert.equal(f.choices.length, 1);
  assert.equal(f.choices[0].count, 1);
  assert.deepEqual(f.choices[0].mediaType, ['image']);
  assert.deepEqual(f.choices[0].sourceType, ['album', 'camera']);
  assert.equal(f.uploads.length, 0);
  assert.equal(f.cropSource.value, f.path);
  const confirming = f.confirm();
  await f.confirm(); await f.save(); await tick();
  assert.equal(f.uploads.length, 1);
  assert.equal(f.writes.length, 0);
  const request = f.uploads[0];
  assert.equal(request.url, '/api/file/upload');
  assert.equal(request.filePath, f.temporary[0]);
  assert.match(request.filePath, /^wxfile:\/\/usr\/wardrobe-\d+-\d+\.jpg$/);
  assert.equal(request.name, 'file');
  assert.deepEqual(request.header, { Authorization: 'Bearer fixture-owner' });
  assert.deepEqual(request.formData, { bizType: 'wardrobe_item_cover' });
  f.succeed(); await pending; await confirming; await tick();
  assert.equal(f.preparing.value, false);
  assert.equal(f.photo.value.fileId, newId);
  assert.equal(f.previews.length, editing ? 1 : 0);
  assert.equal(f.photoSource.value, f.temporary[0]);
  await f.save();
  f.fire('unload');
  assert.deepEqual(f.removed, f.temporary);
  assert.equal(f.writes.length, 1);
  assert.equal(f.writes[0].method, editing ? 'PUT' : 'POST');
  assert.equal(f.writes[0].body.name, '未保存的衣名');
  assert.equal(f.writes[0].body.fileId, newId);
  if (editing) assert.deepEqual(f.writes[0].body, { name: '未保存的衣名', fileId: newId });
});

test('取消选图静默退出，空文件、上传失败和无效附件保留本地预览及草稿，可重新上传', async t => {
  const f = await fixture(t, true);
  let pending = f.upload();
  f.fire('hide');
  f.choices.at(-1).fail({ errMsg: 'chooseMedia:fail cancel' });
  f.fire('show'); await pending;
  assert.equal(f.formError.value, '');
  assert.equal(f.preparing.value, false);
  pending = f.upload();
  f.choices.at(-1).success({ tempFiles: [] });
  await pending;
  assert.match(f.formError.value, /重新选择/);
  assert.equal(f.uploads.length, 0);
  pending = f.upload(); f.select(); await pending;
  f.closeCrop();
  assert.equal(f.form.value.fileId, oldId);
  assert.equal(f.uploads.length, 0);
  pending = f.upload(); f.select(); await pending;
  await f.confirm();
  for (const fail of [() => f.uploads.at(-1).fail(), () => f.succeed('bad-id')]) {
    fail(); await tick();
    assert.match(f.photo.value.error, /重试/);
    assert.equal(f.cropSource.value, '');
    assert.equal(f.photoSource.value, f.temporary[0]);
    assert.equal(f.form.value.name, '未保存的衣名');
    assert.equal(f.photo.value.uploading, false);
    await f.save();
    assert.deepEqual(f.writes, []);
    void f.retryUpload();
    await f.retryUpload();
  }
  assert.equal(f.uploads.length, 3);
  f.succeed(); await tick();
  assert.equal(f.photo.value.error, '');
  assert.equal(f.photo.value.fileId, newId);
  f.removePhoto();
  f.fire('unload');
  assert.deepEqual(f.removed, f.temporary);
  assert.deepEqual(f.writes.map(row => row.path), ['/wardrobe/draft-photos/' + newId]);
});

for (const change of ['离页后返回', '卸载', '切换账号', '权限过期']) test(`微信选图时${change}，迟到的选择不再上传`, async t => {
  const f = await fixture(t, true);
  const pending = f.upload();
  f.fire('hide');
  if (change === '离页后返回') { f.pages.push({ route: 'pages/home/index' }); await tick(); f.pages.pop(); }
  if (change === '卸载') f.fire('unload');
  if (change === '切换账号') f.session.token = 'fixture-other';
  if (change === '权限过期') f.access.expired = true;
  if (change !== '卸载') f.fire('show');
  f.select(); await tick();
  assert.equal(f.uploads.length, 0);
  assert.equal(f.cropSource.value, '');
  await pending;
  assert.equal(f.preparing.value, false);
});

async function stagePhoto(f) {
  const chosen = f.upload(); f.select(); await chosen;
  await f.confirm();
  assert.equal(f.cropSource.value, '');
  assert.equal(f.photo.value.uploading, true);
}

test('临时切后台保留上传，换图后乱序完成只清理旧草稿，卸载清理新草稿', async t => {
  const f = await fixture(t, true);
  await stagePhoto(f);
  f.fire('hide');
  f.fire('show');
  assert.equal(f.photo.value.uploading, true);
  await stagePhoto(f);
  const latest = '33333333-3333-4333-8333-333333333333';
  f.succeed(latest); await tick();
  f.uploads[0].success({ statusCode: 200, data: { code: 0, message: null, data: { id: newId } } });
  await tick();
  assert.equal(f.photo.value.fileId, latest);
  assert.deepEqual(f.writes.map(row => row.path), ['/wardrobe/draft-photos/' + newId]);
  f.fire('unload');
  assert.deepEqual(f.writes.map(row => row.path), [newId, latest].map(id => '/wardrobe/draft-photos/' + id));
  assert.deepEqual(f.removed, f.temporary);
});

for (const action of ['卸载', '移除', '换账号']) test('上传期间' + action + '，迟到的附件仅在原账号下清理', async t => {
  const f = await fixture(t, true);
  await stagePhoto(f);
  if (action === '移除') f.removePhoto();
  if (action === '换账号') f.session.token = 'fixture-other';
  if (action === '卸载') f.fire('unload');
  f.succeed(); await tick();
  assert.equal(f.photo.value, null);
  assert.deepEqual(f.removed, f.temporary);
  assert.deepEqual(f.writes.map(row => row.path), action === '换账号' ? [] : ['/wardrobe/draft-photos/' + newId]);
});

for (const success of [true, false]) test('保存中卸载，等待保存' + (success ? '成功后保留' : '失败后删除') + '附件', async t => {
  const f = await fixture(t);
  await stagePhoto(f);
  f.succeed(); await tick();
  let complete;
  f.access.write = () => new Promise((resolve, reject) => { complete = () => success ? resolve(true) : reject(Error('模拟失败')); });
  const pending = f.save();
  f.fire('unload');
  assert.equal(f.writes.length, 1);
  complete(); await pending;
  assert.deepEqual(f.writes.map(row => row.method), success ? ['POST'] : ['POST', 'DELETE']);
});

test('已上传后重新裁剪，保存失败保留当前照片供重试', async t => {
  const f = await fixture(t, true);
  await stagePhoto(f);
  f.succeed(); await tick();
  f.cropSource.value = f.photoSource.value;
  await f.confirm();
  assert.equal(f.writes[0].path, '/wardrobe/draft-photos/' + newId);
  const latest = '33333333-3333-4333-8333-333333333333';
  f.succeed(latest); await tick();
  f.access.write = () => Promise.reject(Error('模拟失败'));
  await f.save();
  assert.equal(f.photo.value.fileId, latest);
  f.access.write = null;
  await f.save();
  f.fire('unload');
  assert.deepEqual(f.writes.map(row => row.method), ['DELETE', 'PUT', 'PUT']);
  assert.deepEqual(f.removed, f.temporary);
});

test('新选照片可保留整张，原图上传不创建裁剪文件', async t => {
  const f = await fixture(t);
  const chosen = f.upload(); f.select(); await chosen;
  const saving = f.confirmCrop();
  assert.equal(f.uploads[0].filePath, f.path);
  assert.deepEqual(f.temporary, []);
  f.succeed(); await saving; await tick();
  assert.equal(f.photo.value.fileId, newId);
  f.fire('unload');
  assert.deepEqual(f.removed, []);
});

test('竖图上下拖动和放大到边缘时裁剪框仍然铺满', async t => {
  const f = await fixture(t);
  assert.deepEqual(f.placePhoto(3 / 8, 1, 2, 2), { width: 1, height: 2, left: 0, top: 0 });
  assert.deepEqual(f.placePhoto(3 / 8, 2, -2, -2), { width: 2, height: 4, left: -1, top: -3 });
});

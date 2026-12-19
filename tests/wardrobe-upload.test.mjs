import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { transformSync } from 'esbuild';
import { computed, effectScope, nextTick, reactive, ref, watch } from 'vue';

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

async function fixture(t, editing = false) {
  const effects = effectScope();
  t.after(() => effects.stop());
  const hooks = { show: [], hide: [], unload: [] };
  const fire = event => hooks[event].forEach(fn => fn());
  const pages = [{ route: 'pages/goods/wardrobe-edit' }];
  const session = reactive({ token: 'fixture-owner' });
  const temporary = [], removed = [], choices = [], uploads = [], writes = [], previews = [];
  const row = { id: '9223372036854775807', name: '模拟衬衣', fileId: oldId };
  const access = { expired: false };
  const env = {
    computed, ref, watch, nextTick, session, getCurrentInstance: () => ({ uid: 9 }), getCurrentPages: () => pages,
    currentPageAccess: () => access, unlockNavigationRevision: () => 0,
    onShow: fn => hooks.show.push(fn), onHide: fn => hooks.hide.push(fn),
    onLoad: fn => fn(editing ? { id: row.id } : {}), onBackPress() {},
    onUnmounted: fn => hooks.unload.push(fn), onUnload: fn => hooks.unload.push(fn),
    leaveRecordEditor() {}, apiUrl: path => '/api' + path,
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
      if (method) { writes.push({ path, method, body }); return true; }
      if (path === '/wardrobe/categories') return [];
      if (path === '/wardrobe/items/' + row.id) return row;
      throw Error('未声明接口 ' + path);
    },
  };
  load('services/contract.ts', env, 'isAttachmentKey, readResponse');
  load('services/form-required.ts', env, 'missingRequired');
  load('services/image-path.ts', env, 'privateImagePath, publicImageUrl, isSharedCoverPath');
  load('services/native-files.ts', env, 'fileSelectionError');
  load('services/attachments.ts', env, 'chooseAndUploadAttachment, uploadAttachment, authFileUrl');
  load('services/use-image-source.ts', env, 'useImageSource');
  load('services/records/page-scope.ts', env, 'createRecordScope');
  load('pages/goods/services/wardrobe/photo.ts', env, 'renderPhoto, uploadPhoto, placePhoto');
  const wardrobe = { ...env };
  load('pages/goods/services/wardrobe/contract.ts', wardrobe, 'seasons, itemPayload, flattenCategories, id');
  load('pages/goods/services/wardrobe/index.ts', wardrobe, 'itemDetail, fetchWardrobeCategories, saveItem');
  const { itemDetail, fetchWardrobeCategories, saveItem } = wardrobe;
  Object.assign(env, { itemDetail, fetchWardrobeCategories, saveItem });
  effects.run(() => load('pages/goods/wardrobe-edit.uvue', env, 'form, formError, uploading, upload, save, photoSource, confirmCrop, closeCrop, cropSource, cropError'));
  fire('show'); await tick();
  env.form.value.name = '未保存的衣名';
  const path = 'wxfile://tmp/fixture.jpg';
  const select = () => choices.at(-1).success({ tempFiles: [{ tempFilePath: path }] });
  const succeed = (id = newId) => uploads.at(-1).success({ statusCode: 200, data: JSON.stringify({ code: 0, message: null, data: { id } }) });
  const confirm = () => env.confirmCrop(env.placePhoto(1, 1, 0, 0));
  return { ...env, confirm, temporary, removed, fire, pages, choices, uploads, writes, previews, select, succeed, access, path };
}

for (const editing of [false, true]) test(`微信衣橱${editing ? '替换' : '新增'}照片，系统选图返回同一页后显示并保存附件`, async t => {
  const f = await fixture(t, editing);
  const pending = f.upload();
  f.fire('hide'); await tick();
  assert.equal(f.uploading.value, true);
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
  assert.match(request.filePath, /^wxfile:\/\/usr\/wardrobe-\d+\.jpg$/);
  assert.equal(request.name, 'file');
  assert.deepEqual(request.header, { Authorization: 'Bearer fixture-owner' });
  assert.deepEqual(request.formData, { bizType: 'wardrobe_item_cover' });
  f.succeed(); await pending; await confirming; await tick();
  assert.deepEqual(f.removed, f.temporary);
  assert.equal(f.uploading.value, false);
  assert.equal(f.form.value.fileId, newId);
  assert.equal(f.previews.at(-1), '/api/file/preview/' + newId);
  assert.equal(f.photoSource.value, 'wxfile://tmp/preview.jpg');
  await f.save();
  assert.equal(f.writes.length, 1);
  assert.equal(f.writes[0].method, editing ? 'PUT' : 'POST');
  assert.equal(f.writes[0].body.name, '未保存的衣名');
  assert.equal(f.writes[0].body.fileId, newId);
});

test('取消选图静默退出，空文件、上传失败和无效附件保留原照片及草稿，可重新上传', async t => {
  const f = await fixture(t, true);
  let pending = f.upload();
  f.fire('hide');
  f.choices.at(-1).fail({ errMsg: 'chooseMedia:fail cancel' });
  f.fire('show'); await pending;
  assert.equal(f.formError.value, '');
  assert.equal(f.uploading.value, false);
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
  for (const fail of [() => f.uploads.at(-1).fail(), () => f.succeed('bad-id')]) {
    pending = f.confirm(); await tick();
    fail(); await pending;
    assert.match(f.cropError.value, /重试/);
    assert.equal(f.cropSource.value, f.path);
    assert.equal(f.form.value.fileId, oldId);
    assert.equal(f.form.value.name, '未保存的衣名');
    assert.equal(f.uploading.value, false);
  }
  pending = f.confirm(); await tick();
  f.succeed(); await pending;
  assert.deepEqual(f.removed, f.temporary);
  assert.equal(f.formError.value, '');
  assert.equal(f.form.value.fileId, newId);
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
  assert.equal(f.uploading.value, false);
});

test('网络上传期间离页，迟到的照片不能覆盖下一次选择', async t => {
  const f = await fixture(t, true);
  const chosen = f.upload(); f.select(); await chosen;
  const pending = f.confirm(); await tick();
  f.fire('hide'); await pending;
  f.fire('show');
  const retry = f.upload();
  f.succeed(); await tick();
  assert.equal(f.form.value.fileId, oldId);
  assert.equal(f.uploading.value, true);
  f.select(); await retry;
  const confirming = f.confirm(); await tick(); f.succeed(); await confirming;
  assert.equal(f.form.value.fileId, newId);
});

test('新选照片可保留整张，原图上传不创建裁剪文件', async t => {
  const f = await fixture(t);
  const chosen = f.upload(); f.select(); await chosen;
  const saving = f.confirmCrop();
  assert.equal(f.uploads[0].filePath, f.path);
  assert.deepEqual(f.temporary, []);
  f.succeed(); await saving;
  assert.equal(f.form.value.fileId, newId);
});

test('竖图上下拖动和放大到边缘时裁剪框仍然铺满', async t => {
  const f = await fixture(t);
  assert.deepEqual(f.placePhoto(3 / 8, 1, 2, 2), { width: 1, height: 2, left: 0, top: 0 });
  assert.deepEqual(f.placePhoto(3 / 8, 2, -2, -2), { width: 2, height: 4, left: -1, top: -3 });
});

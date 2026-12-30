import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { transformSync } from 'esbuild';
import { ref, reactive, watch, nextTick, effectScope } from 'vue';
const source = (await readFile(new URL('../src/services/use-image-source.ts', import.meta.url), 'utf8')).replace(/^import .*\n/gm, '').replace('export function', 'function');
const require = createRequire(import.meta.url);
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess');
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js');
const policy = (await readFile(new URL('../src/services/image-path.ts', import.meta.url), 'utf8')).replace(/^import .*\n/gm, '').replace(/export function/g, 'function');
function compile(platform) {
  const context = initScopedPreContext(platform, {}, undefined, true).preUVueContext;
  const script = preprocess(policy + '\n' + source, context, { type: 'js' });
  return transformSync(script, { loader: 'ts' }).code;
}
const web = compile('h5'), weixin = compile('mp-weixin'), app = compile('app');
function harness(input = { fileId: 'first' }, script = web) {
  const pending = [], revoked = [], cleanup = [], session = reactive({ token: 'image-owner' }), props = reactive(input);
  const authFileUrl = (id, fallback, { schedule, active }) => {
    const task = async () => {
      if (!active()) return '';
      return new Promise((resolve, reject) => pending.push({ id, fallback, resolve, reject }));
    };
    return schedule ? schedule(task) : task();
  };
  const downloads = [];
  const downloadPublicImage = async url => { downloads.push(url); return 'blob:' + url; };
  const deps = {
    apiUrl: path => 'https://api.example.test/api' + path, unlockNavigationRevision: () => 0,
    downloadPublicImage, ref, watch, onUnmounted: fn => cleanup.push(fn), authFileUrl, session,
    URL: { revokeObjectURL: url => revoked.push(url) },
  };
  const create = new Function(...Object.keys(deps), script + '\nreturn useImageSource;')(...Object.values(deps));
  function mount(props) {
    const scope = effectScope();
    const image = scope.run(() => create(() => props));
    const unmount = cleanup.pop();
    return { ...image, close: () => { unmount(); scope.stop(); } };
  }
  return { ...mount(props), pending, downloads, revoked, props, session, mount };
}
const tick = async () => { await nextTick(); await new Promise(setImmediate); };
test('封面切换时晚到旧下载不能覆盖当前图，且旧 Blob 全部释放', async () => {
  const h = harness();
  h.props.fileId = 'second'; await tick();
  h.pending[1].resolve('blob:second'); await tick();
  h.pending[0].resolve('blob:first'); await tick();
  assert.equal(h.source.value, 'blob:second'); assert.deepEqual(h.revoked, ['blob:first']);
  assert.equal(h.loading.value, true); h.imageLoad(); assert.equal(h.loading.value, false);
  h.close(); assert.deepEqual(h.revoked, ['blob:first']);
  h.session.token = '';
  assert.deepEqual(h.revoked, ['blob:first', 'blob:second']);
});
test('封面失败可重试，离页后完成的下载立即释放', async () => {
  const h = harness(); h.pending[0].reject(new Error('mock')); await tick();
  assert.equal(h.failed.value, true); assert.equal(h.loading.value, false);
  const retry = h.load(); assert.equal(h.failed.value, false); assert.equal(h.loading.value, true);
  h.close(); h.pending[1].resolve('blob:late'); await retry;
  assert.equal(h.source.value, ''); assert.deepEqual(h.revoked, ['blob:late']);
});
test('退出账号立即清空私有封面，不带空令牌再次下载', async () => {
  const h = harness(); h.pending[0].resolve('blob:private'); await tick();
  h.session.token = ''; await tick();
  assert.equal(h.source.value, ''); assert.equal(h.loading.value, false);
  assert.equal(h.pending.length, 1); assert.deepEqual(h.revoked, ['blob:private']); h.close();
});
test('共享封面交给鉴权入口，公共外链不带鉴权下载', async () => {
  const external = 'https://example.test/cover.png';
  const h = harness({ fileId: '', url: external });
  await tick();
  assert.equal(h.source.value, 'blob:' + external);
  assert.equal(h.pending.length, 0);
  h.props.url = '/creative-works/9007199254740993/cover'; await tick();
  assert.equal(h.source.value, '');
  assert.equal(h.pending[0].fallback, h.props.url);
  h.close();
});

test('微信第三方公开封面直接显示，等待加载事件、失败占位和换图均不下载', async () => {
  const h = harness({ publicSrc: 'https://cdn.weread.qq.com/mock.png' }, weixin);
  assert.equal(h.source.value, h.props.publicSrc);
  assert.equal(h.loading.value, true);
  h.imageError();
  assert.equal(h.source.value, '');
  assert.equal(h.failed.value, true);
  assert.equal(h.loading.value, false);
  h.props.publicSrc = 'https://wfqqreader-1252317822.image.myqcloud.com/mock.jpg';
  await tick();
  assert.equal(h.source.value, h.props.publicSrc);
  assert.equal(h.failed.value, false);
  assert.equal(h.loading.value, true);
  h.imageLoad();
  assert.equal(h.loading.value, false);
  assert.deepEqual(h.downloads, []);
  assert.equal(h.pending.length, 0);
  h.close();
});

test('微信同源图片和私有附件保留下载，H5 与 App 仍下载第三方封面', async () => {
  const external = 'https://images.example.test/cover.jpg';
  const internal = 'https://API.example.test:443/home/scene.jpg';
  for (const [platform, url] of [[weixin, internal], [web, external], [app, external]]) {
    const h = harness({ url }, platform);
    await tick();
    assert.deepEqual(h.downloads, [url]);
    assert.equal(h.source.value, 'blob:' + url);
    h.close();
  }
  const h = harness({ fileId: 'private', publicSrc: external }, weixin);
  assert.equal(h.pending[0].id, 'private');
  h.pending[0].resolve('wxfile://private'); await tick();
  assert.equal(h.source.value, 'wxfile://private');
  h.close();
});

test('观影列表共享封面排队时切换内容或离开页面，不下载过期图片', async () => {
  const waiting = [];
  const schedule = task => new Promise((resolve, reject) => waiting.push(() => task().then(resolve, reject)));
  const h = harness({ url: '/creative-works/1/cover', schedule });
  h.props.url = '/creative-works/2/cover';
  await tick();
  assert.equal(waiting.length, 2);
  await waiting.shift()();
  assert.equal(h.pending.length, 0);
  const active = waiting.shift()();
  assert.equal(h.pending[0].fallback, '/creative-works/2/cover');
  h.pending[0].resolve('blob:second');
  await active;
  await tick();
  assert.equal(h.source.value, 'blob:second');
  h.props.url = '/creative-works/3/cover';
  await tick();
  h.close();
  await waiting.shift()();
  assert.equal(h.pending.length, 1);
  assert.deepEqual(h.revoked, ['blob:second']);
});

test('同附件并发只下载一次，列表、编辑和再次进入共享已显示的图片', async () => {
  const h = harness();
  const editor = h.mount(h.props);
  assert.equal(h.pending.length, 1);
  h.pending[0].resolve('blob:shirt'); await tick();
  h.imageLoad();
  assert.equal(editor.source.value, 'blob:shirt');
  editor.close();
  const next = h.mount(h.props);
  assert.equal(next.source.value, 'blob:shirt');
  assert.equal(next.loading.value, false);
  next.close(); h.close();
  const reopened = h.mount(h.props);
  assert.equal(reopened.source.value, 'blob:shirt');
  assert.equal(reopened.loading.value, false);
  assert.equal(h.pending.length, 1);
  assert.deepEqual(h.revoked, []);
  h.session.token = 'other-account'; await tick();
  assert.equal(reopened.source.value, '');
  assert.deepEqual(h.revoked, ['blob:shirt']);
  assert.equal(h.pending.length, 2);
  reopened.close();
});
test('图片解码失败后手动重试重新下载，其他页面仍在用的地址最后释放', async () => {
  const h = harness();
  h.pending[0].resolve('blob:old'); await tick(); h.imageLoad();
  const editor = h.mount(h.props);
  editor.imageError();
  const retry = editor.load();
  assert.equal(h.pending.length, 2);
  assert.deepEqual(h.revoked, []);
  h.pending[1].resolve('blob:new'); await retry;
  assert.equal(editor.source.value, 'blob:new');
  h.close();
  assert.deepEqual(h.revoked, ['blob:old']);
  editor.close();
});
test('缓存只保留最近离开的 32 张图，不淘汰仍在使用的地址', async () => {
  const h = harness();
  h.pending[0].resolve('blob:active'); await tick(); h.imageLoad();
  for (let i = 1; i <= 33; i++) {
    const item = h.mount({ fileId: String(i) });
    h.pending[i].resolve('blob:' + i); await tick(); item.imageLoad(); item.close();
  }
  assert.deepEqual(h.revoked, ['blob:1']);
  h.session.token = ''; await tick();
  assert.equal(new Set(h.revoked).size, 34);
  assert.equal(h.revoked.length, 34);
  h.close();
});

test('衣橱下载并发最多四个，同图合并，离屏或换账号后排队任务不下载', async () => {
  const { scheduleListImage: schedule } = await import('../src/services/list-image-queue.ts');
  const h = harness({ fileId: '0', schedule });
  const photos = Array.from({ length: 7 }, (_, n) => h.mount({ fileId: String(n + 1), schedule }));
  const duplicate = h.mount({ fileId: '1', schedule });
  await tick();
  assert.deepEqual(h.pending.map(r => r.id), ['0', '1', '2', '3']);
  photos[3].close();
  h.pending[0].resolve('blob:0');
  await tick();
  assert.equal(h.pending.length, 5);
  assert.equal(h.pending[4].id, '5');
  h.pending[1].resolve('blob:1');
  await tick();
  assert.equal(duplicate.source.value, 'blob:1');
  assert.equal(h.pending.length, 6);
  h.session.token = '';
  h.pending.slice(2).forEach(r => r.resolve('blob:' + r.id));
  await tick();
  assert.equal(h.pending.length, 6);
  assert.equal(duplicate.source.value, '');
  h.close();
  duplicate.close();
  photos.forEach((p, i) => { if (i !== 3) p.close(); });
});

test('微信榜单回滑复用本页已显示的临时文件，解码失败或新榜单重新下载', async () => {
  const url = '/creative-works/20001/ranking-cover';
  const h = harness({ url, coverFiles: new Map() }, weixin);
  h.pending[0].resolve('wxfile://first'); await tick();
  assert.equal(h.props.coverFiles.size, 0);
  h.imageLoad();
  h.close();
  const back = h.mount(h.props);
  assert.equal(back.source.value, 'wxfile://first');
  assert.equal(h.pending.length, 1);
  back.imageError();
  assert.equal(h.props.coverFiles.size, 0);
  back.close();
  const retry = h.mount(h.props);
  h.pending[1].resolve('wxfile://new'); await tick();
  retry.imageLoad();
  retry.close();
  const other = h.mount({ url, coverFiles: new Map() });
  assert.equal(other.source.value, '');
  assert.equal(h.pending.length, 3);
  other.close();
});

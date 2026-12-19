import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { weixinNextTick } from '../scripts/weixin-next-tick.mjs';

const file = new URL('../node_modules/@dcloudio/uni-mp-vue/dist-x/vue.runtime.esm.js', import.meta.url);
const original = readFileSync(file, 'utf8');

// 执行安装包中的调度、setData 和卸载逻辑。模拟微信视图端，允许回执迟到或永远缺失。
function runtime() {
  const code = weixinNextTick().transform(original, file.pathname).code;
  function section(from, to) {
    const start = code.indexOf(from), end = code.indexOf(to, start);
    assert.ok(start >= 0 && end > start, '复核微信运行时 ' + from);
    return code.slice(start, end);
  }
  return runInNewContext([
    section('function hasComponentEffect(', 'function clone('),
    section('function patch(instance,', 'function initAppConfig('),
    section('function unmountComponent(', 'const oldCreateApp ='),
    '({ patch, nextTick, nextTickMP, unmountComponent, pendingMPInstances })',
  ].join('\n'), {
    process: { env: { NODE_ENV: 'production' } },
    __VUE_OPTIONS_API__: false, __VUE_PROD_DEVTOOLS__: false,
    queue: [], nextTick$1: fn => Promise.resolve().then(fn), queuePostRenderEffect: queueMicrotask,
    NOOP() {}, flushPreFlushCbs() {}, callWithErrorHandling: fn => fn(),
    deepCopy: value => ({ ...value }), diff: value => value,
  });
}

function mount(rt, mpType) {
  const replies = [];
  const instance = {
    ctx: { mpType, $scope: { setData: (_, reply) => replies.push(reply) } },
    proxy: {}, scope: { stop() {} }, update: { active: true }, isUnmounted: false,
  };
  rt.patch(instance, { visible: true }, {});
  return { instance, reply: replies[0], dispose: () => rt.unmountComponent(instance) };
}

const drain = () => new Promise(setImmediate);

test('微信构建只处理目标运行时，升级时若结构变化或未命中则停止构建', t => {
  const platform = process.env.UNI_PLATFORM;
  t.after(() => {
    if (platform === undefined) delete process.env.UNI_PLATFORM;
    else process.env.UNI_PLATFORM = platform;
  });
  const plugin = weixinNextTick();
  for (const target of ['mp-weixin', 'h5', 'app', 'mp-alipay']) {
    process.env.UNI_PLATFORM = target;
    assert.equal(plugin.apply(), target === 'mp-weixin');
  }
  assert.equal(plugin.transform(original, '/src/other.js'), undefined);
  assert.throws(() => plugin.generateBundle(), /复核/);
  assert.throws(() => plugin.transform('changed', file.pathname), /复核/);
  plugin.transform(original, file.pathname);
  plugin.generateBundle();
});

test('卸载旧页面和子组件后，已有和后续的全局等待都能结束，迟到回执不会重复触发', async () => {
  const rt = runtime();
  const page = mount(rt, 'page'), field = mount(rt, 'component');
  let finished = 0, viewCalls = 0;
  rt.nextTick(field.instance, () => { viewCalls++; });
  rt.nextTickMP(() => { finished++; });
  await drain();
  assert.equal(finished, 0);
  field.dispose();
  page.dispose();
  await drain();
  assert.equal(rt.pendingMPInstances.size, 0);
  assert.equal(finished, 1);
  assert.equal(viewCalls, 0);
  await rt.nextTickMP();
  page.reply();
  field.reply();
  await drain();
  assert.equal(finished, 1);
  assert.equal(viewCalls, 0);
});

test('连续跳转时仍等待在用页面的回执，正常组件回调只执行一次', async () => {
  const rt = runtime();
  const current = mount(rt, 'component');
  let calls = 0;
  rt.nextTick(current.instance, () => { calls++; });
  for (let index = 0; index < 100; index++) mount(rt, 'page').dispose();
  let ready = false;
  rt.nextTickMP(() => { ready = true; });
  await drain();
  assert.equal(rt.pendingMPInstances.size, 1);
  assert.equal(ready, false);
  assert.equal(calls, 0);
  current.reply();
  await drain();
  assert.equal(ready, true);
  assert.equal(calls, 1);
  assert.equal(rt.pendingMPInstances.size, 0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { transformSync } from 'esbuild';
import { parse } from '@vue/compiler-sfc';
import { compileString } from 'sass';
const require = createRequire(import.meta.url);
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess');
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js');
function context(platform) {
  return initScopedPreContext(platform === 'android' ? 'app' : platform, {}, platform === 'android' ? 'app-android' : undefined, true).preUVueContext;
}
function evaluate(source, dependencies) {
  const code = transformSync(source.replace(/^import .*$/gm, ''), { loader: 'ts', format: 'cjs' }).code;
  const module = { exports: {} };
  new Function('exports', 'module', ...Object.keys(dependencies), code)(module.exports, module, ...Object.values(dependencies));
  return module.exports;
}

test('Android 导航使用主题实色且不延伸到正文，其他端仍保留下沿渐变', () => {
  const { descriptor } = parse(fs.readFileSync('src/components/PageHeader.uvue', 'utf8'));
  const source = descriptor.styles[0].content;
  const styles = platform => preprocess(source, platform, { type: 'css' });
  const android = styles(context('android'));
  assert.doesNotMatch(android, /linear-gradient/);
  assert.match(android, /bottom: 0;\s*background-color: \$color;/);
  assert.match(android, /navigation-backdrop-clear\s*\{\s*opacity: 0/);
  const ios = initScopedPreContext('app', {}, 'app-ios', true).preUVueContext;
  for (const platform of [ios, context('mp-weixin'), context('h5')]) {
    assert.match(styles(platform), /background-image: linear-gradient/);
  }
});

test('阅读和电影榜单只有 Android 还原被原生请求省略的空日期', async () => {
  const source = fs.readFileSync('src/pages/records/services/ranking.ts', 'utf8');
  for (const kind of ['read', 'movie']) {
    for (const platform of ['android', 'h5', 'mp-weixin']) {
      const row = { workId: '1', rank: 1, title: '模拟作品', subjectId: '2', completed: false };
      const { fetchRankingWorks } = evaluate(preprocess(source, context(platform), { type: 'js' }), {
        request: async () => [{ ...row }], recordId: value => value,
      });
      const read = () => fetchRankingWorks(kind, '3');
      if (platform === 'android') assert.equal((await read())[0].finishDate, null);
      else await assert.rejects(read(), /榜单数据异常/);
      row.finishDate = null;
      assert.equal((await read())[0].finishDate, null);
      row.finishDate = '2026-12-25';
      await assert.rejects(read(), /榜单数据异常/);
      row.completed = true;
      assert.equal((await read())[0].finishDate, row.finishDate);
      row.rank = '1';
      await assert.rejects(read(), /榜单数据异常/);
    }
  }
});

test('微信弹窗的挂载点脱离表单行，打开选择器不增加列间距', () => {
  const { descriptor } = parse(fs.readFileSync('src/components/AdaptiveModal.uvue', 'utf8'));
  const mp = context('mp-weixin');
  const template = preprocess(descriptor.template.content, mp, { type: 'html' });
  const styles = preprocess(descriptor.styles[0].content, mp, { type: 'css' });
  assert.match(template, /<view class="modal-portal-host">\s*<root-portal\b/);
  assert.match(styles, /\.modal-portal-host\s*\{[^}]*position:\s*absolute\b/);
});

for (const platform of ['android', 'mp-weixin', 'h5']) test(`${platform} 封面按可用宽度预留空间，宽高比只计算一次`, () => {
  const styles = preprocess(fs.readFileSync('src/styles/platform.scss', 'utf8'), context(platform), { type: 'css' });
  for (const [width, height] of [[460, 210], [2, 3], [960, 605]]) {
    const css = compileString(styles + `\n.poster { @include cover-frame(${width}, ${height}); }`).css;
    assert.match(css, /width: 100%/);
    assert.match(css, /position: relative/);
    if (platform === 'android') {
      assert.doesNotMatch(css, /aspect-ratio:/);
      const padding = parseFloat(css.match(/padding-top: ([\d.]+)%/)?.[1]);
      assert.ok(Math.abs(padding - 100 * height / width) < 1e-6);
    } else {
      assert.ok(css.includes(`aspect-ratio: ${width}/${height}`) || css.includes(`aspect-ratio: ${width} / ${height}`));
      assert.doesNotMatch(css, /padding-top:/);
    }
  }
});

for (const platform of ['android', 'mp-weixin', 'h5']) test(`${platform} 延迟入场的柱子和标签在等待时保持首帧`, () => {
  const styles = preprocess(fs.readFileSync('src/styles/platform.scss', 'utf8'), context(platform), { type: 'css' });
  const css = compileString(styles + `
    .bar { @include delayed-animation(grow ease, $transform: scaleY(0)); }
    .label { @include delayed-animation(show ease-out, $opacity: 0); }
    .button { @include inherit-button-color; }
  `).css;
  if (platform === 'android') {
    assert.match(css, /transform: scaleY\(0\);\s+animation: grow ease forwards;/);
    assert.match(css, /opacity: 0;\s+animation: show ease-out forwards;/);
    assert.doesNotMatch(css, /backwards|color: inherit/);
  } else {
    assert.match(css, /animation: grow ease backwards;/);
    assert.match(css, /animation: show ease-out backwards;/);
    assert.match(css, /color: inherit;/);
    assert.doesNotMatch(css, /forwards|opacity: 0|scaleY\(0\)/);
  }
});

for (const platform of ['android', 'mp-weixin', 'h5']) test(`${platform} 画布逻辑尺寸统一，原生 backing store 不被覆盖`, () => {
  const source = preprocess(fs.readFileSync('src/services/canvas-surface.ts', 'utf8'), context(platform), { type: 'js' });
  const surface = evaluate(source, { uni: { getWindowInfo: () => ({ pixelRatio: 3 }) }, window: { matchMedia: () => ({ matches: false }) } });
  const transforms = [], canvas = { width: 112, height: 112 };
  surface.configureCanvasSurface({ canvas, setTransform: (...args) => transforms.push(args) }, 56, 56);
  assert.equal(canvas.width, platform === 'android' ? 112 : 168);
  assert.deepEqual(transforms, [[platform === 'android' ? 2 : 3, 0, 0, platform === 'android' ? 2 : 3, 0, 0]]);
  assert.equal(surface.reduceCanvasMotion(), platform !== 'h5');
});

test('Android 外链只启动 HTTPS 系统入口，启动失败可反馈且不依赖 plus', () => {
  const calls = [], state = { fail: false };
  class Intent { static ACTION_VIEW = 'view'; constructor(action, uri) { this.action = action; this.uri = uri; } }
  const Uri = { parse(value) { const url = new URL(value); return { getScheme: () => url.protocol.slice(0, -1), getHost: () => url.hostname || null, getUserInfo: () => url.username || url.password || null }; } };
  const source = fs.readFileSync('src/uni_modules/aio-external-link/utssdk/app-android/index.uts', 'utf8');
  const native = evaluate(source, { Intent, Uri, UTSAndroid: { getUniActivity: () => ({ startActivity(intent) { if (state.fail) throw Error('模拟系统拒绝'); calls.push(intent); } }) } });
  assert.equal(native.openExternalWeb('https://example.test/video'), true);
  for (const url of ['http://example.test/', 'file:///tmp/demo', 'javascript:alert(1)', 'https://user@example.test/']) assert.equal(native.openExternalWeb(url), false);
  state.fail = true;
  assert.equal(native.openExternalWeb('https://example.test/'), false);
  assert.equal(calls.length, 1);
  const service = preprocess(fs.readFileSync('src/services/external-link.ts', 'utf8'), context('android'), { type: 'js' });
  const messages = [];
  const links = evaluate(service, { openExternalWeb: native.openExternalWeb, uni: { showToast: value => messages.push(value) } });
  links.openExternalLink('https://example.test/');
  assert.equal(messages[0].title, '无法打开链接，请重试');
});

for (const platform of ['android', 'mp-weixin']) test(`${platform} 公共头像按钮在选择前通知页面，忙碌时不再选择`, () => {
  const { descriptor } = parse(fs.readFileSync('src/components/AvatarPickerButton.uvue', 'utf8'));
  const source = preprocess(descriptor.scriptSetup.content, context(platform), { type: 'js' });
  const events = [], choices = [], props = { disabled: false, loading: false };
  const adapter = evaluate(source + '\nexport {begin}', { defineProps: () => props, defineEmits: () => (...args) => events.push(args), uni: { chooseImage: value => choices.push(value) } });
  adapter.begin();
  assert.deepEqual(events, [['start']]);
  assert.equal(choices.length, platform === 'android' ? 1 : 0);
  if (platform === 'android') {
    choices[0].success({ tempFilePaths: ['mock-image.png'] });
    assert.deepEqual(events[1], ['selected', { detail: { avatarUrl: 'mock-image.png' } }]);
  }
  const count = events.length;
  props.loading = true; adapter.begin();
  props.loading = false; props.disabled = true; adapter.begin();
  assert.equal(events.length, count);
});

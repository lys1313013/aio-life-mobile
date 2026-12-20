import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { computed, ref } from 'vue';
import { parse } from '@vue/compiler-sfc';
import { transformSync } from 'esbuild';
const require = createRequire(import.meta.url);
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess');
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js');
const read = file => fs.readFileSync(file, 'utf8');
const tabs = JSON.parse(read('src/services/tab-bar.generated.json'));
function harness(pagePath = 'pages/time/index') {
  const pending = [], feedback = [], timers = new Set();
  const source = read('src/services/weixin-tab-bar.ts').replace(/^import[^\n]+\n/gm, '').replace(/export /g, '');
  const service = new Function('ref', 'tabs', 'uni', 'setTimeout', 'clearTimeout',
    transformSync(source, { loader: 'ts' }).code + '\nreturn { useTabNavigation, markTabReady, forgetTab, beginTabTransition, cancelTabTransition }')(
    ref, tabs, {
      switchTab(options) {
        pending.push(options);
        service.beginTabTransition(options.url.slice(1));
      },
      showLoading: () => assert.fail('切换不得打开全局提示'),
      hideLoading: () => assert.fail('切换不得关闭其他操作的提示'),
      showToast: () => feedback.push('error'),
    }, callback => { timers.add(callback); return callback; }, callback => timers.delete(callback));
  service.markTabReady(pagePath);
  return { ...service, ...service.useTabNavigation(pagePath), pending, feedback, timers };
}

test('四个 tab 从当前页切换，当前项/非法项无请求，连续点击只发一次', () => {
  for (const [index, tab] of tabs.entries()) {
    const h = harness(tab.pagePath);
    h.switchTab(index); h.switchTab(-1); h.switchTab(4);
    assert.equal(h.pending.length, 0);
    const target = (index + 1) % tabs.length;
    h.markTabReady(tabs[target].pagePath);
    h.switchTab(target); h.switchTab((index + 2) % tabs.length);
    assert.equal(h.pending.length, 1);
    assert.equal(h.pending[0].url, '/' + tabs[target].pagePath);
    assert.equal(h.switching.value, true);
    h.pending[0].complete();
    assert.equal(h.switching.value, false);
  }
});

test('首次点击立即切换，目标挂载才解锁，卸载后重建也不显示全局提示', () => {
  const h = harness();
  const target = tabs[2].pagePath;
  h.switchTab(2); h.switchTab(3);
  assert.equal(h.pending.length, 1);
  assert.equal(h.pending[0].url, '/' + target);
  h.pending[0].complete();
  h.markTabReady(tabs[0].pagePath);
  assert.equal(h.switching.value, true);
  h.markTabReady(target);
  assert.equal(h.timers.size, 0);
  assert.equal(h.switching.value, false);
  h.switchTab(2);
  h.pending[1].complete();
  assert.equal(h.switching.value, false);
  h.forgetTab(target);
  h.switchTab(2);
  h.pending[2].complete();
  assert.equal(h.switching.value, true);
  h.markTabReady(target);
  assert.equal(h.switching.value, false);
  assert.deepEqual(h.feedback, []);
});

test('四个底栏各自绑定本页选中态，只有发起页更新忙碌状态，跨页连点仍只导航一次', () => {
  const h = harness();
  const { scriptSetup } = parse(read('src/components/PageTabBar.uvue')).descriptor;
  const context = initScopedPreContext('mp-weixin', {}, undefined, true).preUVueContext;
  const script = preprocess(scriptSetup.content, context, { type: 'js' });
  const code = transformSync(script.replace(/^import .*$/gm, ''), { loader: 'ts' }).code;
  const setup = new Function('defineProps', 'computed', 'ref', 'inject', 'tabs', 'useTabNavigation',
    code + '\nreturn {activeIndex, switching, switchTab, position, slideClass, slideOffset}');
  const bars = tabs.map(({ pagePath }, index) => {
    h.markTabReady(pagePath);
    const bar = setup(() => ({ pagePath }), computed, ref, (name, fallback) => {
      assert.ok(['tabCompact', 'tabSlideOffset'].includes(name));
      return fallback;
    }, tabs, h.useTabNavigation);
    assert.equal(bar.position.value.left, index * 100 / tabs.length + '%');
    assert.equal(bar.position.value.width, 100 / tabs.length + '%');
    for (const from of tabs.keys()) {
      bar.slideOffset.value = from - index;
      assert.equal(bar.position.value['--aio-tab-from'], (from - index) * 100 + '%');
      assert.equal(bar.slideClass.value, from === index ? '' : 'page-tab-slide');
    }
    return bar;
  });
  for (const [i, bar] of bars.entries()) {
    const target = (i + 3) % bars.length;
    bar.switchTab(target);
    bars[target].switchTab(i);
    assert.equal(h.pending.length, i + 1);
    assert.deepEqual(bars.map(b => b.activeIndex.value), [0, 1, 2, 3]);
    assert.deepEqual(bars.map(b => b.switching.value), bars.map(b => b === bar));
    h.pending[i].complete();
    assert.ok(bars.every(b => !b.switching.value));
    assert.deepEqual(bars.map(b => b.activeIndex.value), [0, 1, 2, 3]);
  }
});

test('首次和缓存切换失败只反馈一次并允许重试，来源页卸载时释放锁', () => {
  for (const cached of [false, true]) {
    const h = harness();
    if (cached) h.markTabReady(tabs[2].pagePath);
    h.switchTab(2);
    h.pending[0].fail(); h.pending[0].complete();
    assert.deepEqual(h.feedback, ['error']);
    h.switchTab(2);
    assert.equal(h.pending.length, 2);
    h.forgetTab(tabs[1].pagePath);
    assert.equal(h.switching.value, false);
    assert.equal(h.timers.size, 0);
  }
});

test('切后台和超时均释放锁，旧回调不能释放新请求或重复报错', () => {
  const h = harness();
  h.markTabReady(tabs[2].pagePath);
  h.switchTab(2);
  h.cancelTabTransition();
  assert.equal(h.switching.value, false);
  assert.equal(h.timers.size, 0);
  assert.deepEqual(h.feedback, []);
  h.switchTab(2);
  for (const timer of h.timers) timer();
  assert.equal(h.switching.value, false);
  h.switchTab(3);
  for (const old of h.pending.slice(0, 2)) { old.fail(); old.complete(); }
  assert.deepEqual(h.feedback, ['error']);
  assert.equal(h.switching.value, true);
  h.markTabReady(tabs[3].pagePath);
  assert.equal(h.switching.value, false);
});

test('微信选中背景从来源格滑到本页并回弹，不裁切、不遮住图文，减少动态效果时直接到位', () => {
  const { template, styles } = parse(read('src/components/PageTabBar.uvue')).descriptor;
  const row = template.ast.children[0].children[0];
  const classes = row.children.map(el => el.props.find(prop => prop.name === 'class')?.value.content);
  assert.deepEqual(classes, ['page-tab-track', 'page-tab-item']);
  const css = styles[0].content;
  for (const layer of ['track', 'position']) {
    assert.match(css, new RegExp('\\.page-tab-' + layer + '\\s*\\{[^}]*overflow: visible;'));
  }
  assert.match(css, /\.page-tab-track\s*\{[^}]*z-index: 0;[^}]*pointer-events: none;/);
  assert.match(css, /\.page-tab-item\s*\{[^}]*z-index: 1;/);
  assert.match(template.content, /item.pagePath === pagePath/);
  assert.match(template.content, /class="page-tab-position" :class="slideClass" :style="position"/);
  assert.match(css, /\.page-tab-slide\s*\{\s*animation: page-tab-arrive 320ms cubic-bezier\(\.22, \.86, \.28, 1\.08\)/);
  assert.match(css, /@keyframes page-tab-arrive\s*\{\s*from \{ transform: translateX\(var\(--aio-tab-from\)\); \}\s*to \{ transform: translateX\(0\); \}/);
  assert.doesNotMatch(css, /\.page-tab-position\s*\{[^}]*transition/);
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]+\.page-tab-slide[^}]*animation: none/);
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]+\.page-tab-row[^}]*transition: none/);
});

test('嵌套弹窗登记只控制原生画布，重复释放不会提前恢复背景', () => {
  const source = read('src/services/modal-presence.ts').replace(/^import[^\n]+\n/gm, '').replace(/export /g, '');
  const registry = new Function('computed', 'ref', transformSync(source, { loader: 'ts' }).code + '\nreturn {registerModal, modalOpen}')(computed, ref);
  const outer = registry.registerModal(), inner = registry.registerModal();
  assert.equal(registry.modalOpen.value, true);
  inner(); inner();
  assert.equal(registry.modalOpen.value, true);
  outer(); outer();
  assert.equal(registry.modalOpen.value, false);
});

test('四个微信 tab 共用页面容器：底栏在文档流，弹层全屏且无底栏重复遮罩', () => {
  for (const tab of tabs) {
    const entry = read('src/' + tab.pagePath + '.uvue');
    const name = tab.pagePath.split('/')[1];
    const panel = name[0].toUpperCase() + name.slice(1) + 'Tab';
    const page = read('src/pages/' + name + '/' + panel + '.uvue');
    assert.ok(entry.includes("useTabEntry('" + tab.pagePath + "')"));
    assert.ok(page.includes("useTabPanel('" + tab.pagePath + "')"));
    assert.ok(read('src/components/WeixinTabWindow.uvue').includes('<' + panel + ' />'));
    assert.ok(!page.includes('class="tab-page') || page.includes('@include tab.page-frame;'));
    assert.match(page, new RegExp('<TabPage page-path="' + tab.pagePath + '">'));
    assert.doesNotMatch(page, /tabCompact/);
    assert.match(page, /@include tab\.page-inset/);
    assert.match(page, /useTabBarScroll\(tab\)/);
    assert.match(page, /@scroll="onTabScroll"|onTabScroll\(event\)/);
    assert.doesNotMatch(page, /tabPageStyle|useTabPage/);
  }
  const shell = read('src/components/TabPage.uvue');
  assert.match(shell, /<slot \/>/);
  assert.match(shell, /<PageTabBar/);
  const bar = read('src/components/PageTabBar.uvue');
  assert.doesNotMatch(bar, /mask|blur|padding-top|position: fixed/);
  assert.match(shell, /inject\('tabSafeBottom'/);
  const styles = read('src/styles/_tab-bar.scss');
  for (const source of [bar, styles, read('src/components/FloatingActionButton.uvue')]) {
    assert.match(source, /var\(--aio-tab-safe-bottom, env\(safe-area-inset-bottom\)\)/);
  }
  assert.match(styles, /\.ui-tab-page-inset \{\s*@include with-inset/);
  assert.doesNotMatch(read('src/styles/spacing.scss'), /ui-tab-page-inset/);
  for (const source of [shell, read('src/components/FloatingActionButton.uvue')]) {
    assert.match(source, /@include tab\.with-inset using \(\$inset\)/);
  }
  const time = read('src/pages/time/TimeTab.uvue');
  assert.match(time, /@include tab\.with-inset using \(\$inset\) \{\s*\.time-viewport \{ margin-bottom: \$inset/);
  assert.match(time, /\.time-scroll \{ margin-bottom: calc\(0px - \$inset\)/);
  assert.doesNotMatch(read('src/components/TimeTimeline.uvue'), /tab\.with-inset/);
  assert.match(bar, /@include tab\.tablet \{ height: \$space-tabBarTabletHeight/);
  assert.match(bar, /height: \$space-tabBarHeight/);
  assert.match(bar, /inject\('tabCompact', ref\(false\)\)/);
  assert.match(bar, /'page-tab-compact': compact/);
  assert.match(bar, /@include tab\.selection/);
  assert.match(bar, /isDark.value \? colors.dark : colors.light/);
  assert.doesNotMatch(read('src/custom-tab-bar/index.wxml'), /<view|<image/);
  for (const file of ['src/services/modal-presence.ts', 'src/services/theme.ts', 'src/components/AdaptiveModal.uvue', 'src/components/TimeEndPicker.uvue']) {
    assert.doesNotMatch(read(file), /getTabBar|setModalHandler|syncModalTabBar|tabBarInset/);
  }
});

test('底栏配置只来自 pages.json，开启微信 custom 保留系统路由', () => {
  const result = spawnSync(process.execPath, ['scripts/generate-weixin-tab-bar.cjs', '--check'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const pages = JSON.parse(read('src/pages.json').replace(/^\s*\/\/.*$/gm, ''));
  assert.deepEqual(tabs, pages.tabBar.list);
  assert.match(read('src/pages.json'), /\/\/ #ifdef MP-WEIXIN\s+"custom": true/);
});

test('重复生成相同的底栏菜单不触发 H5 热更新，菜单变化仍写入新内容', t => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'tab-bar-generator-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(join(dir, 'scripts'));
  fs.mkdirSync(join(dir, 'src/services'), { recursive: true });
  const script = join(dir, 'scripts/generate-weixin-tab-bar.cjs');
  const menu = join(dir, 'src/services/tab-bar.generated.json');
  fs.copyFileSync('scripts/generate-weixin-tab-bar.cjs', script);
  const generate = list => {
    fs.writeFileSync(join(dir, 'src/pages.json'), JSON.stringify({ tabBar: { list } }));
    const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  };
  generate(tabs);
  fs.utimesSync(menu, 1, 1);
  const before = fs.statSync(menu).mtimeMs;
  generate(tabs);
  assert.equal(fs.statSync(menu).mtimeMs, before);
  const changed = tabs.map((tab, index) => index ? tab : { ...tab, text: '模拟首页' });
  generate(changed);
  assert.deepEqual(JSON.parse(read(menu)), changed);
});

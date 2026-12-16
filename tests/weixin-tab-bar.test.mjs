import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { computed, ref } from 'vue';
import { parse } from '@vue/compiler-sfc';
import { transformSync } from 'esbuild';
const read = file => fs.readFileSync(file, 'utf8');
const tabs = JSON.parse(read('src/services/tab-bar.generated.json'));
function harness(pagePath = 'pages/time/index') {
  const pending = [], loading = [], feedback = [], timers = new Set();
  const source = read('src/services/weixin-tab-bar.ts').replace(/^import[^\n]+\n/gm, '').replace(/export /g, '');
  const service = new Function('ref', 'tabs', 'uni', 'setTimeout', 'clearTimeout',
    transformSync(source, { loader: 'ts' }).code + '\nreturn { useTabNavigation, markTabReady, forgetTab, cancelTabTransition }')(
    ref, tabs, {
      switchTab: options => pending.push(options),
      showLoading: options => { loading.push(options); feedback.push('show'); },
      hideLoading: options => { assert.equal(options.noConflict, true); feedback.push('hide'); },
      showToast: () => feedback.push('error'),
    }, callback => { timers.add(callback); return callback; }, callback => timers.delete(callback));
  service.markTabReady(pagePath);
  return { ...service, ...service.useTabNavigation(pagePath), pending, loading, feedback, timers };
}

test('四个 tab 从当前页切换，当前项/非法项无请求，连续点击只发一次', () => {
  for (const [index, tab] of tabs.entries()) {
    const h = harness(tab.pagePath);
    h.switchTab(index); h.switchTab(-1); h.switchTab(4);
    assert.equal(h.pending.length, 0);
    const target = (index + 1) % tabs.length;
    h.markTabReady(tabs[target].pagePath);
    h.switchTab(target); h.switchTab((index + 2) % tabs.length);
    assert.equal(h.loading.length, 0);
    assert.equal(h.pending.length, 1);
    assert.equal(h.pending[0].url, '/' + tabs[target].pagePath);
    assert.equal(h.switching.value, true);
    h.pending[0].complete();
    assert.equal(h.switching.value, false);
  }
});

test('首次切换先开原生提示，目标首屏就绪后收起；卸载后的页面重新走冷切换', () => {
  const h = harness();
  const target = tabs[2].pagePath;
  h.switchTab(2); h.switchTab(3);
  assert.equal(h.loading.length, 1);
  assert.equal(h.pending.length, 0);
  assert.equal(h.loading[0].mask, true);
  h.loading[0].complete();
  assert.equal(h.pending[0].url, '/' + target);
  h.pending[0].complete();
  h.markTabReady(tabs[0].pagePath);
  assert.deepEqual(h.feedback, ['show']);
  assert.equal(h.switching.value, true);
  h.markTabReady(target);
  assert.deepEqual(h.feedback, ['show', 'hide']);
  assert.equal(h.timers.size, 0);
  assert.equal(h.switching.value, false);

  h.switchTab(2);
  assert.equal(h.loading.length, 1);
  h.pending[1].complete();
  h.forgetTab(target);
  h.switchTab(2);
  assert.equal(h.loading.length, 2);
});

test('切换失败反馈且可以重试；高亮始终取页面路由，无提前改选中状态', () => {
  const h = harness();
  h.switchTab(2); h.loading[0].complete();
  h.pending[0].fail(); h.pending[0].complete();
  assert.deepEqual(h.feedback, ['show', 'hide', 'error']);
  h.switchTab(2);
  h.loading[1].complete();
  assert.equal(h.pending.length, 2);
  assert.match(read('src/components/PageTabBar.uvue'), /item.pagePath === pagePath/);
});

test('切后台和切换超时会撤掉原生提示，迟到的回调不会再次导航或收掉新提示', () => {
  const h = harness();
  h.switchTab(2);
  h.cancelTabTransition();
  h.loading[0].complete();
  assert.equal(h.pending.length, 0);
  assert.deepEqual(h.feedback, ['show', 'hide']);
  h.switchTab(2);
  h.loading[1].complete();
  for (const timer of h.timers) timer();
  assert.deepEqual(h.feedback, ['show', 'hide', 'show', 'hide', 'error']);
  h.switchTab(3);
  h.pending[0].fail(); h.pending[0].complete();
  assert.equal(h.feedback.at(-1), 'show');
  assert.equal(h.switching.value, true);
});

test('微信底栏滑块独立于按钮，跨项时不被裁切也不盖住图文', () => {
  const { template, styles } = parse(read('src/components/PageTabBar.uvue')).descriptor;
  const row = template.ast.children[0].children[0];
  const classes = row.children.map(el => el.props.find(prop => prop.name === 'class')?.value.content);
  assert.deepEqual(classes, ['page-tab-track', 'page-tab-item']);
  const css = styles[0].content;
  for (const layer of ['track', 'slider']) {
    assert.match(css, new RegExp('\\.page-tab-' + layer + '\\s*\\{[^}]*overflow: visible;'));
  }
  assert.match(css, /\.page-tab-track\s*\{[^}]*z-index: 0;[^}]*pointer-events: none;/);
  assert.match(css, /\.page-tab-item\s*\{[^}]*z-index: 1;/);
  assert.match(css, /\.page-tab-slider\s*\{[^}]*transition: transform/);
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]+\.page-tab-slider[^}]*transition: none/);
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
    const page = read('src/' + tab.pagePath + '.uvue');
    assert.match(page, new RegExp('<TabPage page-path="' + tab.pagePath + '">'));
    assert.doesNotMatch(page, /tabCompact/);
    assert.match(page, /@include tab\.page-inset/);
    assert.match(page, /useTabBarScroll\(\)/);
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
  const time = read('src/pages/time/index.uvue');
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

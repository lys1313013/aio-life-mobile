import { readFile, readdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import { parse } from '@vue/compiler-sfc';
const source = await readFile(new URL('../src/services/navigation-layout.ts', import.meta.url), 'utf8');
const { navigationLayout, navigationContentLayout } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const spacing = JSON.parse(await readFile(new URL('../src/styles/spacing.json', import.meta.url), 'utf8'));

test('导航和搜索必须在滚动区外，避免微信下拉刷新带动固定元素', async () => {
  const root = new URL('../src/', import.meta.url);
  for (const file of await readdir(root, { recursive: true })) {
    if (!file.endsWith('.uvue')) continue;
    const source = await readFile(new URL(file, root), 'utf8');
    if (!/<Page(Header|Search)\b/.test(source)) continue;
    function visit(node, scrolling = false) {
      if (!node.tag) return;
      if (node.tag === 'PageHeader' || node.tag === 'PageSearch') {
        assert.ok(!scrolling, `${file}:${node.loc.start.line} 请将 ${node.tag} 移到 MobilePage 的 #header 插槽或滚动区外`);
      }
      for (const child of node.children) {
        const header = child.props?.some(prop => prop.name === 'slot' && prop.arg?.content === 'header');
        visit(child, scrolling || node.tag === 'scroll-view' || (node.tag === 'MobilePage' && !header));
      }
    }
    for (const node of parse(source).descriptor.template.ast.children) visit(node);
  }
});

test('App 首页仅避让状态栏，普通页面保留导航高度', () => {
  const info = { windowWidth: 400, statusBarHeight: 44 };
  const home = navigationContentLayout(info, null, spacing, { spacerOnly: true });
  assert.equal(home.statusBarHeight, info.statusBarHeight);
  assert.equal(home.headerHeight, 0);
  assert.ok(navigationContentLayout(info, null, spacing, {}).navigationHeight >= spacing.controlMin);
});

test('不同状态栏与胶囊尺寸下，导航避让系统区域且保留触控高度', () => {
  for (const [width, status, top, capsuleWidth] of [[320, 20, 26, 87], [390, 54, 60, 87], [430, 59, 65, 101], [768, 24, 32, 87]]) {
    const capsule = { top, height: 32, width: capsuleWidth, left: width - capsuleWidth - 7, right: width - 7 };
    const layout = navigationLayout({ windowWidth: width, statusBarHeight: status }, capsule, spacing);
    assert.equal(layout.statusBarHeight, status);
    assert.ok(layout.navigationHeight >= spacing.controlMin);
    assert.equal(width - layout.rightInset, capsule.left - spacing.inline);
    assert.ok(width - layout.rightInset - spacing.page >= 168, '日期与前后切换能完整显示');
    assert.equal(status + layout.navigationHeight / 2, capsule.top + capsule.height / 2);
    const profile = navigationContentLayout({ windowWidth: width, statusBarHeight: status }, capsule, spacing, {
      contentMinWidth: 0, actionsMinWidth: spacing.controlMin * 2,
    });
    assert.equal(profile.wrapActions, false, '主题和扫码按钮与胶囊同排');
    assert.ok(width - profile.rightInset <= capsule.left - spacing.inline, '扫码按钮与胶囊留出间距');
  }
});
test('衣橱等无标题导航优先同排，操作较多时仍避让微信胶囊', () => {
  function measure(width, count, title = '') {
    const capsule = { top: 51, height: 32, width: 96, left: width - 105, right: width - 9 };
    return navigationContentLayout({ windowWidth: width, statusBarHeight: 45 }, capsule, spacing, {
      back: true, title, contentMinWidth: title ? spacing.controlMin : 0, actionsMinWidth: count * spacing.controlMin,
    });
  }
  for (const [width, count] of [[375, 4], [390, 4], [390, 5], [400, 4], [400, 5], [430, 5], [768, 5]]) {
    const layout = measure(width, count);
    assert.equal(layout.actionsOnly, true);
    assert.equal(layout.wrapActions, false);
    assert.equal(layout.headerHeight, layout.navigationHeight);
    assert.ok(layout.availableWidth >= count * spacing.controlMin);
    assert.equal(layout.leftInset + spacing.controlMin + layout.availableWidth, width - 105 - spacing.inline);
  }
  for (const layout of [measure(320, 4), measure(375, 5)]) {
    assert.equal(layout.actionsOnly, true);
    assert.equal(layout.wrapActions, true);
    assert.equal(layout.headerHeight, layout.navigationHeight + layout.actionsHeight);
  }
  const titled = measure(400, 5, '其他页面');
  assert.equal(titled.actionsOnly, false);
  assert.equal(titled.wrapActions, true);
});

test('胶囊尺寸尚不可用时保留避让；窗口变化后采用新位置', () => {
  const info = { windowWidth: 390, statusBarHeight: 54 };
  for (const capsule of [{}, { top: 0, height: 0, width: 0, left: 0, right: 0 }]) {
    const layout = navigationLayout(info, capsule, spacing);
    assert.equal(layout.navigationHeight, 48);
    assert.equal(layout.rightInset, 96 + spacing.inline);
  }
  assert.equal(navigationLayout(info, null, spacing).rightInset, spacing.page);
  assert.equal(navigationLayout({ windowWidth: 768, statusBarHeight: 24 }, { top: 32, height: 32, width: 87, left: 660, right: 747 }, spacing).rightInset, 108 + spacing.inline);
});

test('电脑微信已显示独立标题栏时，首页不占位，操作栏使用完整内容宽度', () => {
  const info = { windowWidth: 512, screenTop: 44, statusBarHeight: 20 };
  const rect = { top: 6, height: 32, width: 156, left: 348, right: 504 };
  for (const capsule of [{ desktop: true, ...rect }, { desktop: true }, { desktop: true, ...rect, top: 25 }]) {
    const home = navigationContentLayout(info, capsule, spacing, { spacerOnly: true });
    assert.equal(home.statusBarHeight + home.headerHeight, 0);
    const profile = navigationContentLayout(info, capsule, spacing, { contentMinWidth: 0, actionsMinWidth: spacing.controlMin * 2 });
    assert.equal(profile.statusBarHeight + profile.headerHeight, spacing.controlMin);
    assert.equal(profile.availableWidth, info.windowWidth - 2 * spacing.page);
    const child = navigationContentLayout(info, capsule, spacing, { back: true });
    assert.equal(child.availableWidth, profile.availableWidth - spacing.controlMin - spacing.detail);
  }
});

test('电脑微信浮动胶囊仍避让，窗口切换到独立标题栏后重新计算', () => {
  const info = { windowWidth: 512, statusBarHeight: 0, screenTop: 0 };
  const rect = { desktop: true, top: 6, height: 32, width: 156, left: 348, right: 504 };
  const overlay = navigationLayout(info, rect, spacing, true);
  assert.equal(overlay.navigationHeight, spacing.controlMin);
  assert.equal(info.windowWidth - overlay.rightInset, rect.left - spacing.inline);
  assert.equal(navigationLayout({ ...info, screenTop: 44 }, rect, spacing, true).navigationHeight, 0);
  // 部分桌面窗口仍回传手机样式的胶囊，原算法会产生 82px 空行。
  const simulated = { ...rect, top: 25, width: 97, left: 407 };
  assert.equal(navigationLayout(info, simulated, spacing, true).navigationHeight, 0);
  assert.equal(navigationLayout(info, { ...simulated, desktop: false }, spacing, true).navigationHeight, 82);
});

test('横屏刘海与两侧安全区只在正文边距未覆盖的部分避让', () => {
  const phone = navigationContentLayout({ windowWidth: 874, safeAreaInsets: { left: 62, right: 62 } }, null, spacing, {
    contentMinWidth: 176, actionsMinWidth: 280,
  })
  assert.equal(phone.leftInset, spacing.page + 62)
  assert.equal(phone.rightInset, spacing.page + 62)
  assert.equal(phone.wrapActions, false)
  const tablet = navigationContentLayout({ windowWidth: 1210, safeAreaInsets: { left: 20, right: 20 } }, null, spacing, {})
  assert.equal(tablet.leftInset, (1210 - spacing.contentMax) / 2 + spacing.page)
})

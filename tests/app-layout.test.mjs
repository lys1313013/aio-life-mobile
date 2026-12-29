import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { transformSync } from 'esbuild';
import { parse } from '@vue/compiler-sfc';

test('未传滚动位置或传入非有限数字时，公共页面不向原生控件发送 NaN', async () => {
  const source = fs.readFileSync(new URL('../src/components/MobilePage.uvue', import.meta.url), 'utf8');
  const { descriptor } = parse(source);
  const script = descriptor.scriptSetup.content.replace(/^import .*$/gm, '');
  const prefix = `const createScrollLower = () => ({}); const useAppLayout = () => ({ compactFloatingAction: () => false }); const input = {}; const computed = fn => ({ get value() { return fn() } });
    const ref = value => ({ value }), defineProps = () => input, withDefaults = props => props;
    const provide = () => {}, useRefreshTheme = () => 'black', onMounted = () => {}, defineEmits = () => {};
    const useMenuPageDisplay = () => ({ ready: { value: true }, locked: { value: false } });`;
  const code = transformSync(prefix + script + '\nexport { input, nativeScrollTop }', { loader: 'ts', format: 'esm' }).code;
  const m = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
  for (const value of [undefined, null, NaN, Infinity, -Infinity]) {
    m.input.scrollTop = value;
    assert.equal(m.nativeScrollTop.value, 0);
  }
  m.input.scrollTop = 128.5;
  assert.equal(m.nativeScrollTop.value, 128.5);
  assert.match(descriptor.template.content, /:scroll-top="nativeScrollTop"/);
});

test('App 网格随窗口变化、整行摘要在平板恢复等宽，账本保留四列', async () => {
  const source = fs.readFileSync(new URL('../src/services/app-layout.ts', import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '');
  const spacing = JSON.parse(fs.readFileSync(new URL('../src/styles/spacing.json', import.meta.url), 'utf8'));
  const palette = JSON.parse(fs.readFileSync(new URL('../src/theme.json', import.meta.url), 'utf8'));
  const prefix = `const palette=${JSON.stringify(palette)};
    const themePalette=()=>isDark.value ? palette.dark : palette.light;
    const spacing=${JSON.stringify(spacing)};
    const isDark={value:false}; const ref=value=>({value});
    let resize; const onResize=fn=>{resize=fn}, onShow=()=>{};
    const windowInfo={windowWidth:390,windowHeight:800};
    const uni={getWindowInfo:()=>({...windowInfo})};`;
  const code = transformSync(prefix + source + '\nexport {resize,windowInfo,isDark}', { loader: 'ts', format: 'esm' }).code;
  const m = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
  const layout = m.useAppLayout();
  for (const width of [400, spacing.floatingActionCompactMaxWidth, spacing.floatingActionCompactMaxWidth + 1, 390]) {
    m.windowInfo.windowWidth = width;
    m.resize();
    assert.equal(layout.compactFloatingAction(), width <= spacing.floatingActionCompactMaxWidth);
  }
  assert.deepEqual(m.appScrollColumns(0, 3, 'inline'), { track: {}, cell: {} });
  for (const length of [1, 3, 4, 6]) {
    const { track, cell } = m.appScrollColumns(length, 3, 'inline');
    const columns = Math.max(length, 3);
    assert.equal(track.width, length <= 3 ? '100%' : `calc((${length * 100}% + ${(length - 3) * spacing.inline}px) / 3)`);
    assert.equal(cell.width, `calc((100% - ${spacing.inline * (columns - 1)}px) / ${columns})`);
    assert.equal(cell.flexShrink, 0);
    assert.equal(track.flexShrink, 0);
  }
  for (const style of [layout.appGridItem(2, 'inline'), layout.appGridCell(0, 2, 2, 'inline'), layout.appLedgerCell(false)]) {
    assert.equal(style.flexBasis, 'auto', '列宽优先于卡片 flex: 1 的零基准');
    assert.equal(style.flexGrow, 0);
    assert.equal(style.flexShrink, 0);
  }
  assert.equal(layout.appGridItem(2, 'section', [[700, 3]], true).width, 'calc((100% - 0px) / 1)');
  assert.equal(layout.appGridItem(2, 'section').width, `calc((100% - ${spacing.section}px) / 2)`);
  const gutter = `${spacing.section}px`;
  const columns = [[600, 3], [1000, 4]];
  assert.deepEqual(
    Array.from({ length: 5 }, (_, index) => {
      const { marginRight, marginBottom } = layout.appGridCell(index, 5, 2, 'section', columns);
      return [marginRight, marginBottom];
    }),
    [[gutter, gutter], ['0px', gutter], [gutter, gutter], ['0px', gutter], [gutter, '0px']],
  );
  m.windowInfo.windowWidth = 768; m.resize();
  assert.equal(layout.appGridItem(2, 'section', [[700, 3]], true).width, `calc((100% - ${spacing.section * 2}px) / 3)`);
  assert.equal(layout.appLedgerCell(true).width, '72px');
  assert.equal(layout.appLedgerCell(false).width, `calc((100% - ${72 + spacing.detail * 3}px) / 3)`);
  assert.equal(layout.appGridCell(2, 5, 2, 'section', columns).marginRight, '0px');
  assert.equal(layout.appGridCell(3, 5, 2, 'section', columns).marginBottom, '0px');
  m.windowInfo.windowWidth = 1440; m.resize();
  assert.equal(layout.appGridCell(2, 5, 2, 'section', columns).width, `calc((100% - ${spacing.section * 3}px) / 4)`);
  for (const count of [3, 4, 5, 6, 7]) {
    const cells = Array.from({ length: count * 3 - 1 }, (_, i) => layout.appGridCell(i, count * 3 - 1, count, 'section'));
    cells.forEach((cell, i) => {
      const last = i % count === count - 1;
      assert.equal(cell.flexGrow, last ? 1 : 0);
      assert.equal(cell.width, last ? '0px' : `calc((100% - ${spacing.section * (count - 1)}px) / ${count})`);
      assert.equal(cell.marginRight, last ? '0px' : gutter);
      assert.equal(cell.marginBottom, i >= count * 2 ? '0px' : gutter);
    });
  }
  for (const [width, count] of [[320, 3], [400, 3], [640, 4], [768, 5], [1440, 7]]) {
    m.windowInfo.windowWidth = width;
    m.resize();
    const cells = Array.from({ length: count }, (_, i) =>
      layout.appGridCell(i, count, 3, 'section', [[640, 4], [768, 5], [1200, 7]], 'page'));
    const widths = cells.map(cell => parseFloat(cell.width));
    assert.ok(widths.every(Number.isInteger));
    assert.ok(Math.max(...widths) - Math.min(...widths) <= 1);
    assert.equal(cells.reduce((sum, cell) => sum + parseFloat(cell.width) + parseFloat(cell.marginRight), 0),
      Math.min(width, spacing.contentMax) - spacing.page * 2);
  }
  assert.deepEqual(layout.appViewport(.6), { height: '480px' });
  assert.equal(m.appTextColor(true).color, '#000000');
  assert.equal(m.appButtonTextColor().color, '#ffffff');
  m.isDark.value = true;
  assert.equal(m.appTextColor(true).color, '#ffffff');
  assert.equal(m.appButtonTextColor().color, '#000000');
  assert.equal(m.appButtonTextColor(false).color, '#eeeeef');
});

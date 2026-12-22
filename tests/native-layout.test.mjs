import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parse } from '@vue/compiler-sfc';
import { parse as parseTemplate } from '@vue/compiler-dom';
import postcss from 'postcss';
import { nativeLayoutCss } from '../scripts/native-layout-css.mjs';
import { prepareNativeComponents } from '../scripts/prepare-native-layout.mjs';

function snapshot(t, template, style, components = {}, platform = 'app-android') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aio-layout-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const folder of ['pages', 'components']) fs.mkdirSync(path.join(dir, folder));
  for (const [name, source] of Object.entries(components)) fs.writeFileSync(path.join(dir, 'components', name + '.uvue'), source);
  const page = path.join(dir, 'pages', 'index.uvue');
  fs.writeFileSync(page, `<script setup lang="ts">const test = true</script>
<template>${template}</template>
<style scoped lang="scss">${style}</style>`);
  const { gaps } = prepareNativeComponents(dir, platform);
  const result = parse(fs.readFileSync(page, 'utf8'));
  assert.deepEqual(result.errors, []);
  const tree = parseTemplate(result.descriptor.template.content, { prefixIdentifiers: true, expressionPlugins: ['typescript'] });
  const css = result.descriptor.styles[0].content;
  const definitions = new Map([...css.matchAll(/\.(aio-native-\d+) \{ ([^}]+) \}/g)].map(match => [match[1], match[2]]));
  const nodes = new Map();
  function collect(node) {
    const id = node.props?.find(p => p.name === 'id')?.value.content;
    if (id) nodes.set(id, node);
    node.children?.forEach(collect);
  }
  collect(tree);
  function styles(id, data = {}) {
    const element = nodes.get(id);
    assert.ok(element, id);
    const expression = element.props.find(p => p.arg?.content === 'class')?.exp.content;
    if (!expression) return '';
    const names = new Function(...Object.keys(data), 'return ' + expression)(...Object.values(data));
    return [names].flat(Infinity).map(name => definitions.get(name)).filter(Boolean).join(' ');
  }
  return { styles, nodes, gaps };
}

test('原生端对齐数值与单位，保留未转换的媒体查询和非项目样式', t => {
  const css = '.amount { align-items: baseline } .first { align-items: start } .middle { align-items: center } ' +
    '@media (min-width: 768px) { .amount { align-items: baseline } }';
  const { gaps } = snapshot(t, '<view class="amount"><text/><text/></view>', css);
  const compile = (platform, file = '/snapshot/pages/index.uvue') =>
    postcss([nativeLayoutCss(gaps, platform)]).process(css, { from: file }).css;
  const android = compile('app-android');
  assert.match(android, /\.amount \{ align-items: flex-end/);
  assert.match(android, /\.first \{ align-items: flex-start/);
  assert.match(android, /\.middle \{ align-items: center/);
  assert.match(android, /@media .*?align-items: baseline/);
  assert.equal(compile('app-ios'), compile('app-android'));
  assert.equal(compile('app-android', '/other/components/widget.uvue'), css);
});

test('原生端百分比宽度限制使用原生可解析的长度表达式，固定值、已有运算和普通宽度不变', t => {
  const css = '.box { min-width: 37.5%; max-width: 100%; width: 50%; } ' +
    '.fixed { min-width: 44px; max-width: calc(100% - 12px) }';
  const { gaps } = snapshot(t, '<view class="box"><view class="fixed"/></view>', css);
  const compile = platform => postcss([nativeLayoutCss(gaps, platform)]).process(css, { from: 'pages/index.uvue' }).css;
  assert.equal(compile('app-android'), '.box { min-width: calc(37.5% - 0px); max-width: calc(100% - 0px); width: 50%; } ' +
    '.fixed { min-width: 44px; max-width: calc(100% - 12px) }');
  assert.equal(compile('app-ios'), compile('app-android'));
});

test('原生快照仅移除已处理的间距声明，保留其他样式、动态单位和未转换的选择器', t => {
  const source = `.row { display: flex; flex-direction: row; gap: 8px; padding: 12px }
    .vertical { gap: 10% } .other { column-gap: 8px } .ui-gap-md { gap: 12px }
    @media (min-width: 768px) { .row { gap: 16px } }`;
  const { styles, gaps } = snapshot(t, '<view class="row"><text/><text id="label"/></view><view class="vertical"><text/><text/></view>', source);
  const processCss = file => postcss([nativeLayoutCss(gaps)]).process(source, { from: file }).css;
  const compiled = processCss('/snapshot/pages/index.uvue?vue&type=style&lang.scss');
  assert.match(styles('label'), /margin-left: 8px/);
  assert.match(compiled, /flex-direction: row; padding: 12px/);
  assert.match(compiled, /\.vertical \{ gap: 10%/);
  assert.match(compiled, /\.other \{ column-gap: 8px/);
  assert.match(compiled, /gap: 16px/);
  assert.doesNotMatch(compiled, /gap: 12px/);
  assert.equal(processCss('/snapshot/pages/other.uvue'), source);
});

test('原生间距跟随实际可见项，覆盖条件分支、模板、循环与绝对定位', t => {
  const { styles, nodes } = snapshot(t, `<view class="row">
    <!-- #ifdef MP-WEIXIN --><text id="mp" /><!-- #endif -->
    <view id="icon" v-if="open" />
    <view v-else-if="loading" id="busy" />
    <view class="overlay" id="fixed" />
    <template v-if="expanded"><view v-for="item in list" :key="item.id" id="loop" /></template>
    <text id="tail" />
  </view>`, `$gap: 8px; .row { flex-direction: row; gap: $gap; } .overlay { position: absolute; }`);
  assert.ok(!nodes.has('mp'));
  for (const id of ['icon', 'busy', 'fixed']) assert.equal(styles(id), '');
  const index = nodes.get('loop').props.find(p => p.name === 'for').forParseResult.key.content;
  const model = { open: false, loading: false, expanded: true, list: [] };
  assert.equal(styles('loop', { ...model, [index]: 0 }), '');
  assert.match(styles('loop', { ...model, [index]: 1 }), /margin-left: 8px/);
  assert.equal(styles('tail', model), '');
  assert.match(styles('tail', { ...model, list: [1] }), /margin-left: 8px/);
  assert.match(styles('tail', { ...model, expanded: false, loading: true }), /margin-left: 8px/);
});

test('原生换行按水平和垂直间距分别计算，等宽列不挤掉最后一列', t => {
  const { styles } = snapshot(t, `<view class="grid" id="grid"><view v-for="i in rows" :key="i" class="cell" id="cell" /></view>`,
    `.grid { flex-direction: row; flex-wrap: wrap; gap: 12px 8px; margin-bottom: 16px; }
    .cell { width: calc((100% - 2 * 8px) / 3); }`);
  assert.match(styles('grid'), /margin-right: -8px; margin-bottom: 4px/);
  assert.match(styles('cell'), /margin-right: 8px; margin-bottom: 12px/);
  assert.match(styles('cell'), /width: calc\(100% \/ 3 - 8px\)/);
});

test('手工间距和 appGridCell 不重复补齐，条件编译及媒体查询不会改变 App 方向', t => {
  const { styles } = snapshot(t, `<view class="group"><view class="space"/><text id="second"/><text id="third"/></view>
    <view class="group"><view v-for="(x,i) in rows" id="cell" :style="appGridCell(i,rows.length,2,'inline')" /></view>`,
    `.group { gap: 12px; } .space { margin-bottom: 12px; }
    /* #ifndef APP */ .group { flex-direction: row; } /* #endif */
    @media (min-width: 768px) { .group { flex-direction: row; } }`);
  assert.equal(styles('second'), '');
  assert.match(styles('third'), /margin-top: 12px/);
  assert.equal(styles('cell'), '');
});

test('插槽按实际容器分别留白，默认与具名插槽各自从第一项开始', t => {
  const { styles } = snapshot(t, `<Actions><template #secondary><view id="remove" /><view id="pin" /></template>
    <view id="cancel" /><view id="save" /></Actions>`, '', {
    Actions: `<template><view><view class="secondary"><slot name="secondary" /></view><view class="row"><slot /></view></view></template>
      <style scoped lang="scss">.row {flex-direction:row;gap:8px;} .secondary {gap:4px;}</style>`,
  });
  assert.equal(styles('remove'), '');
  assert.match(styles('pin'), /margin-top: 4px/);
  assert.equal(styles('cancel'), '');
  assert.match(styles('save'), /margin-left: 8px/);
});

test('横竖切换、稀疏与密集间距跟随绑定，循环只插入一次下标', t => {
  const { styles, nodes } = snapshot(t, `<view class="info" :class="[{ 'column': days > 1 }]">
    <text id="text" v-for="item in list" />
  </view><view :class="small ? 'compact' : 'wide'"><view/><view id="cell"/></view>`,
  `.info { flex-direction: row; gap: 4px; } .column { flex-direction: column; gap: 1px; }
   .compact { flex-direction: row; gap: 1px; } .wide { flex-direction: row; gap: 8px; }`);
  const index = nodes.get('text').props.find(p => p.name === 'for').forParseResult.key.content;
  assert.equal(styles('text', { days: 1, [index]: 0 }), '');
  assert.equal(styles('text', { days: 1, [index]: 1 }), 'margin-left: 4px;');
  assert.equal(styles('text', { days: 7, [index]: 1 }), 'margin-top: 1px;');
  assert.equal(styles('cell', { small: true }), 'margin-left: 1px;');
  assert.equal(styles('cell', { small: false }), 'margin-left: 8px;');
});

test('普通、行内与无间距模式混用计算类时，箭头只保留当前模式的间距', t => {
  const { styles, gaps } = snapshot(t, `<view class="picker" :class="[inputClasses, { 'inline': inline, 'flush': flush }]">
    <text/><view id="arrow"/>
  </view>`, '.picker { flex-direction: row; gap: 8px; } .inline { gap: 4px; } .flush { gap: 0; }');
  assert.equal(styles('arrow', { inline: false, flush: false }), 'margin-left: 8px;');
  assert.equal(styles('arrow', { inline: true, flush: false }), 'margin-left: 4px;');
  assert.equal(styles('arrow', { inline: true, flush: true }), '');
  assert.ok(gaps['pages/index.uvue'].includes('.flush'));
});

test('切换布局时原有 margin 被清零才恢复间距，条件项隐藏仍保留前一项', t => {
  const { styles } = snapshot(t, `<view class="column">
    <text/><view class="cover" v-if="visible" :class="{ 'large': featured }"/>
    <text id="caption" />
  </view>`, '.column { gap: 8px; } .cover { margin: 4px 0; } .large { margin: 0; }');
  assert.equal(styles('caption', { visible: true, featured: false }), '');
  assert.equal(styles('caption', { visible: true, featured: true }), 'margin-top: 8px;');
  assert.equal(styles('caption', { visible: false, featured: false }), 'margin-top: 8px;');
});

test('横向轨道只在对应插槽分支出现时留白，卡片尾部操作跟随插槽显隐', t => {
  const { styles } = snapshot(t, `<Shelf :featured="expanded"><view v-for="(book, i) in books" id="book"/></Shelf>
    <view :class="{ 'with-action': !!$slots.action }"><view id="content"/><slot name="action"/></view>`,
    '.with-action { flex-direction: row; gap: 8px }', {
      Shelf: `<template><HorizontalScroll v-if="featured"><view class="track"><slot /></view></HorizontalScroll>
        <view v-else><slot/></view></template><style scoped lang="scss">.track { flex-direction: row; gap: 8px; }</style>`,
    });
  assert.equal(styles('book', { i: 1, expanded: false }), '');
  assert.equal(styles('book', { i: 0, expanded: true }), '');
  assert.equal(styles('book', { i: 1, expanded: true }), 'margin-left: 8px;');
  assert.equal(styles('content', { $slots: {} }), '');
  assert.equal(styles('content', { $slots: { action: true } }), 'margin-right: 8px;');
});

test('原生 text 沿用最近一层主题色，已有状态色和显式样式优先', t => {
  const { styles } = snapshot(t, `<view class="surface" :class="{ 'surface-dark': isDark }"><view>
    <text id="plain" /><text id="own" class="accent"/><text id="bound" :style="textStyle"/>
  </view></view>`, `.surface {color:#27272a;} .surface-dark {color:#eeeeef;} .accent {color:blue;}`);
  assert.match(styles('plain', { isDark: false }), /color: #27272a/);
  assert.match(styles('plain', { isDark: true }), /color: #eeeeef/);
  assert.equal(styles('own'), '');
  assert.equal(styles('bound'), '');
});

test('同一排卡片的末行只占用一次区块间距，独占一行仍沿用实际参数的行距', t => {
  const { styles, nodes } = snapshot(t, `<view class="row" id="stats">
    <Metric :style="appGridItem(2, 'inline', [], true)" id="full" />
    <Metric v-for="n in 2" :style="appGridItem(2, 'inline')" id="other"/>
  </view>
  <view class="row" id="group"><Metric :style="appGridItem(2, 'section')" /></view>
  <view class="row" id="ledger"><text v-for="i in 4" :style="appLedgerCell(i === 1)" id="amount"/></view>`,
    '.row { flex-direction: row; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }');
  for (const id of ['stats', 'group']) {
    const { props } = nodes.get(id);
    assert.ok(props.findIndex(p => p.arg?.content === 'class') > props.findIndex(p => p.name === 'class'));
  }
  assert.equal(styles('stats'), 'margin-bottom: 4px;');
  assert.equal(styles('group'), 'margin-bottom: 0px;');
  for (const id of ['full', 'other', 'ledger', 'amount']) assert.equal(styles(id), '');
});

test('换行按样式表顺序取行距，宽项保留整行，行内计算的列宽不再扣列距', t => {
  const { styles } = snapshot(t, `<view class="special row" id="grid">
    <view class="cell" id="cell" :class="[theme, { 'wide': item.full || item.label.length > 4 }]" />
  </view>
  <view class="row" id="computed"><view v-for="item in rows" id="sized" :style="{ width: cardWidth }" /></view>`,
    `.row { flex-direction: row; flex-wrap: wrap; gap: 8px; } .special { row-gap: 12px; }
     .cell { width: calc((100% - 16px) / 3); } .wide { width: 100%; }`);
  assert.match(styles('grid'), /margin-bottom: -12px/);
  assert.match(styles('cell', { theme: '', item: { label: '短' } }), /width: calc\(100% \/ 3 - 8px\)/);
  assert.doesNotMatch(styles('cell', { theme: '', item: { full: true } }), /100% \/ 3/);
  assert.match(styles('computed'), /justify-content: space-between/);
  assert.equal(styles('sized'), 'margin-bottom: 8px;');
});

test('Android 横向滚动区让自然宽度轨道铺满视口，保留明确列宽、图表总宽和锚点插槽', t => {
  for (const platform of ['app-android', 'app-ios']) {
    const { styles } = snapshot(t, `
      <HorizontalScroll><view id="calendar" class="calendar"><view /></view></HorizontalScroll>
      <HorizontalScroll><view id="legend" class="legend"><text /></view></HorizontalScroll>
      <HorizontalScroll><view id="fixed" class="fixed" /></HorizontalScroll>
      <HorizontalScroll><view id="dynamic" :style="trackStyle" /></HorizontalScroll>
      <HorizontalScroll><template #anchored><scroll-view id="scroll"/></template></HorizontalScroll>`,
    '.calendar { min-width: 308px; } .legend { flex-direction: row; } .fixed { width: 120px; }', {}, platform);
    for (const id of ['calendar', 'legend']) {
      assert.equal(styles(id), platform === 'app-android' ? 'flex-grow: 1; flex-shrink: 0;' : '');
    }
    for (const id of ['fixed', 'dynamic', 'scroll']) assert.equal(styles(id), '');
  }
});

test('各端只处理自己的模板分支，含引号的条件和循环仍是合法 Vue 表达式', t => {
  for (const platform of ['app-android', 'app-ios']) {
    const { styles, nodes } = snapshot(t, `<view class="row">
      <!-- #ifdef APP-ANDROID --><text id="android" v-if='kind === "grid"' /><!-- #endif -->
      <!-- #ifdef APP-IOS --><text id="ios" v-if="kind === 'grid'" /><!-- #endif -->
      <text id="label" :class='{"selected": active}' />
    </view>
    <view class="row"><view id="item" v-for="action in [&quot;cancel&quot;, &quot;save&quot;]" /></view>`,
    '.row { flex-direction: row; gap: 8px; }', {}, platform);
    assert.equal(nodes.has('android'), platform === 'app-android');
    assert.equal(nodes.has('ios'), platform === 'app-ios');
    assert.equal(styles('label', { kind: 'list', active: true }), '');
    assert.match(styles('label', { kind: 'grid', active: false }), /margin-left: 8px/);
    const loop = nodes.get('item').props.find(p => p.name === 'for');
    assert.equal(loop.forParseResult.source.content, '["cancel", "save"]');
  }
});

test('iOS 原生宽度断点按窗口切换，列距与方向随行列布局一起变化', t => {
  const css = `.row { flex-direction: column; gap: 8px } .cell {width:100%}
    @media (min-width: 600px) {
      .row { flex-direction: row; flex-wrap: wrap }
      .cell { width: calc((100% - 8px) / 2) }
    }
    @media (min-width: 900px) { .cell { width: calc((100% - 16px) / 3) } }
    @media (min-width: 390px) and (max-width: 480px) { .badge { padding: 4px } }
    @media (prefers-reduced-motion: reduce) { .row { animation: none } }`;
  const { styles, gaps } = snapshot(t, '<view class="row"><view class="cell"/><view class="cell" id="last"><text id="badge" :class="{ badge: enabled }"/></view></view>', css, {}, 'app-ios');
  assert.equal(styles('last', { aioWindowWidth: 390 }), 'margin-top: 8px;');
  for (const [width, count] of [[600,2],[899,2],[900,3],[1200,3]]) {
    const rendered = styles('last', { aioWindowWidth: width });
    assert.ok(rendered.includes('width: calc(100% / ' + count + ' - 8px)'));
    assert.match(rendered, /margin-right: 8px/);
    assert.doesNotMatch(rendered, /margin-top/);
  }
  for (const width of [389,390,480,481]) for (const enabled of [false,true]) {
    assert.equal(styles('badge', { aioWindowWidth: width, enabled }), enabled && width >= 390 && width <= 480 ? 'padding: 4px;' : '');
  }
  const converted = postcss([nativeLayoutCss(gaps, 'app-ios')]).process(css, { from: 'pages/index.uvue' }).css;
  assert.doesNotMatch(converted, /@media \(min-width/);
  assert.match(converted, /prefers-reduced-motion/);
});

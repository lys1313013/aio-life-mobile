import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { compileString, Logger } from 'sass';
import { parse as parseCss } from 'postcss';
import { parse } from '@vue/compiler-sfc';
import { parse as parseTemplate } from '@vue/compiler-dom';
import { transformNativeButtons } from '../scripts/prepare-native-buttons.mjs';

function visitTemplateElements(check, options = {}) {
  function visit(node, file, descriptor) {
    if (node.type === 1) {
      check(node, file, descriptor);
    }
    for (const child of node.children || []) visit(child, file, descriptor);
  }
  function walk(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory() && entry.name !== 'uni_modules') walk(file);
      else if (entry.isFile() && entry.name.endsWith('.uvue')) {
        const { descriptor } = parse(fs.readFileSync(file, 'utf8'));
        if (descriptor.template) visit(parseTemplate(descriptor.template.content, options), file, descriptor);
      }
    }
  }
  walk(fileURLToPath(new URL('../src', import.meta.url)));
}

function propName(prop) {
  return prop.name === 'bind' ? prop.arg?.content : prop.name;
}

test('分类和动态长列表可搜索，年份、周期和评分等有序值保留原生选择器', () => {
  const wheels = [];
  const dialogs = [];
  const searchable = new Set(['所属项目', '笔记本', '父菜单', '字典类型', '显示所需账号', '关系类型', '平台']);
  const ordered = new Set(['年份', '选择年份', '计费周期', '级别', '评分']);
  visitTemplateElements((node, file) => {
    const field = node.props.find(prop => prop.name === 'label')?.value?.content.trim();
    if (ordered.has(field) && ['CategoryField', 'category-field', 'DictTypePicker', 'dict-type-picker'].includes(node.tag)) {
      dialogs.push(`${file}:${node.loc.start.line} ${field}`);
    }
    const native = node.tag === 'picker';
    if (!native && node.tag !== 'FormField' && node.tag !== 'form-field') return;
    const mode = node.props.find(prop => propName(prop) === (native ? 'mode' : 'kind'));
    // picker 省略 mode 时默认为 selector。接口和变量提供的选项数量由业务用例验证。
    if (mode ? mode.value?.content !== 'selector' : !native) return;
    const label = node.props.find(prop => ['label', 'display-label', 'aria-label'].includes(prop.name)
      && (prop.value?.content.trim().endsWith('分类') || searchable.has(prop.value?.content.trim())));
    const options = node.props.find(prop => propName(prop) === (native ? 'range' : 'options'))?.exp?.ast;
    if (label || (!ordered.has(field) && options?.type === 'ArrayExpression' && options.elements.length >= 5)) {
      wheels.push(`${file}:${node.loc.start.line} ${label?.value.content || '长列表'}`);
    }
  }, { prefixIdentifiers: true, expressionPlugins: ['typescript'] });
  assert.deepEqual(wheels, [], '分类和长列表应使用可搜索、可直接点选的通用选择器');
  assert.deepEqual(dialogs, [], '有固定顺序的年份、周期、级别和评分无需搜索弹窗');
});

test('横向分类统一使用 PagerTabs，纵向分类导航保留 sidebar', () => {
  const pagerTabs = path.resolve('src/components/PagerTabs.uvue');
  const editor = path.resolve('src/components/TimeRecordEditor.uvue');
  let exerciseTabs = false;
  visitTemplateElements((node, file) => {
    if (node.tag === 'CategoryTabs' || node.tag === 'category-tabs') {
      const variant = node.props.find(prop => prop.name === 'variant')?.value?.content;
      if (file !== pagerTabs) assert.equal(variant, 'sidebar', `${file} 的横向分类请使用 PagerTabs`);
    }
    if (node.tag !== 'PagerTabs' && node.tag !== 'pager-tabs') return;
    if (file === editor && node.props.some(prop => prop.value?.content === 'time-exercise-tab')) exerciseTabs = true;
    const props = new Set(node.props.map(propName));
    assert.ok(props.has('label') && props.has('id-prefix'), `${file} 缺少分类名称或滚动锚点前缀`);
    assert.ok(props.has('current') || props.has('multiple'), `${file} 的单选分类缺少选中下标`);
  });
  assert.ok(exerciseTabs, '运动分组复用公共分类栏的横向滚动');
});

test('横向滚动统一经公共视口裁剪，微信锚点与滚动节点保留在同一作用域', () => {
  const component = path.resolve('src/components/HorizontalScroll.uvue');
  const anchored = new Set();
  const viewports = new Map();
  const className = node => node.props.find(prop => prop.name === 'class')?.value?.content;
  visitTemplateElements((node, file, descriptor) => {
    if (node.tag === 'HorizontalScroll') {
      const name = className(node);
      viewports.set(name, (viewports.get(name) ?? 0) + 1);
      const slot = node.children.find(child => child.tag === 'template'
        && child.props.some(prop => prop.name === 'slot' && prop.arg?.content === 'anchored'));
      if (slot) anchored.add(slot.children.find(child => child.tag === 'scroll-view'));
    }
    if (node.tag !== 'scroll-view' || !node.props.some(prop => propName(prop) === 'scroll-x')) return;
    const at = `${file}:${node.loc.start.line}`;
    if (file !== component) {
      assert.ok(anchored.has(node), `${at} 应使用 HorizontalScroll`);
      assert.ok(node.props.some(prop => propName(prop) === 'scroll-into-view'), at);
      assert.match(node.loc.source, /:id=/, at);
    }
    assert.equal(className(node), 'horizontal-native', at);
    assert.ok(node.props.some(prop => prop.name === 'enhanced' && !prop.value), at);
    assert.ok(node.props.some(prop => propName(prop) === 'show-scrollbar' && prop.exp?.content === 'false'), at);
    assert.ok(node.children.some(child => child.tag === 'view' && className(child) === 'horizontal-gutter'), at);
    assert.ok(descriptor.styles.some(style => style.content.includes('styles/horizontal-scroll')), at);
  });
  assert.ok(viewports.get('calendar-scroll') >= 2, '日期选择器和提交热力图都要隐藏横向滚动条');
  for (const name of ['book-scroll', 'reading-scroll', 'shelf-scroll', 'category-tabs',
    'timeline-scroll', 'chart-legend-scroll', 'chart-plot-scroll', 'distribution-legend-scroll', 'project-scroll']) {
    assert.ok(viewports.has(name), name);
  }
});

test('页面与局部滚动区统一隐藏滚动条，仅笔记列表和笔记编辑页保留', () => {
  const page = path.resolve('src/components/MobilePage.uvue');
  const notes = path.resolve('src/pages/records/notes.uvue');
  const editor = path.resolve('src/pages/records/note-edit.uvue');
  visitTemplateElements((node, file, descriptor) => {
    if (!['MobilePage', 'mobile-page', 'scroll-view'].includes(node.tag)) return;
    const at = `${file}:${descriptor.template.loc.start.line + node.loc.start.line - 1}`;
    const flags = node.props.filter(prop => ['show-scrollbar', 'showScrollbar'].includes(propName(prop)));
    if (node.tag !== 'scroll-view') {
      assert.deepEqual(flags.map(prop => prop.exp?.content), file === notes ? ["kind === 'memo'"] : [], at);
      return;
    }
    // 微信端也必须启用增强模式，不能漏掉整页刷新容器和弹窗。
    assert.ok(node.props.some(prop => prop.name === 'enhanced' && !prop.value), at);
    const classes = node.props.find(prop => prop.name === 'class')?.value?.content.split(/\s+/);
    const main = file === page && classes?.includes('mobile-page-scroll');
    const note = file === editor && classes?.includes('note-scroll');
    assert.deepEqual(flags.map(prop => prop.exp?.content), [main ? 'showScrollbar' : note ? 'true' : 'false'], at);
  });
});

test('所有多行输入框统一隐藏键盘上方的完成栏', () => {
  const missing = [];
  visitTemplateElements((node, file) => {
    if (node.tag !== 'textarea') return;
    const bars = node.props.filter(prop => propName(prop) === 'show-confirm-bar');
    if (bars.length !== 1 || bars[0].exp?.content !== 'false') {
      missing.push(`${file}:${node.loc.start.line}`);
    }
  });
  assert.deepEqual(missing, [], 'textarea 必须显式绑定 :show-confirm-bar="false"');
});

test('所有页面及公共控件关闭平台按下反馈，避免默认灰底和透明度闪动', () => {
  const missing = [];
  visitTemplateElements((node, file) => {
    const feedback = node.props.filter(prop => propName(prop) === 'hover-class');
    if (node.tag !== 'button' && !feedback.length) return;
    if (feedback.length !== 1 || feedback[0].type !== 6 || feedback[0].value?.content !== 'none') {
      missing.push(`${file}:${node.loc.start.line} <${node.tag}>`);
    }
  });
  assert.deepEqual(missing, [], '自绘按钮必须显式使用 hover-class="none"，保留 loading、选中与键盘焦点状态');
});

// 检查 Sass 实际输出，包含嵌套 @content 和间接 mixin。条件规则不能单独保证默认底色。
function protectedButtonSelectors(styles, directory) {
  const backgrounds = new Set(), important = new Set();
  for (const { content } of styles) {
    const { css } = compileString(content, { loadPaths: [directory], logger: Logger.silent });
    parseCss(css).walkDecls('background-color', declaration => {
      const rule = declaration.parent;
      if (rule.type !== 'rule' || rule.parent.type !== 'root') return;
      for (const selector of rule.selectors) {
        backgrounds.add(selector);
        if (declaration.important) important.add(selector);
      }
    });
  }
  return new Set([...important].filter(selector =>
    !backgrounds.has(selector + '-dark') || important.has(selector + '-dark')));
}

test('按钮底色识别嵌套样式，拒绝只在特定尺寸生效或遗漏深色保护的声明', () => {
  const content = `
    @mixin press { background-color: transparent; @content; }
    .nested { @include press { background-color: transparent !important; } }
    .plain { @include press; }
    .themed { background-color: white !important; }
    .themed-dark { background-color: black; }
    @media (max-width: 400px) { .narrow { background-color: red !important; } }
  `;
  assert.deepEqual([...protectedButtonSelectors([{ content }], process.cwd())], ['.nested']);
});

test('有禁用或加载状态的内置按钮显式保留组件底色', () => {
  const missing = [];
  const backgroundClasses = new WeakMap();
  visitTemplateElements((node, file, descriptor) => {
    if (node.tag !== 'button' || !node.props.some(prop => ['disabled', 'loading'].includes(propName(prop)))) return;
    const style = node.props.find(prop => propName(prop) === 'style');
    if (/\bbackgroundColor\b|\bbackground-color\s*:/.test(style?.value?.content || style?.exp?.content || '')) return;

    if (!backgroundClasses.has(descriptor)) {
      backgroundClasses.set(descriptor, protectedButtonSelectors(descriptor.styles, path.dirname(file)));
    }
    const selectors = backgroundClasses.get(descriptor);
    const classes = node.props.find(prop => prop.name === 'class')?.value?.content.split(/\s+/) || [];
    if (!classes.some(name => selectors.has('.' + name))) missing.push(`${file}:${node.loc.start.line}`);
  });
  assert.deepEqual(missing, [], '内置按钮必须显式设置行内背景，或在编译后用 !important 保留组件底色');
});

test('Android 首页卡片的刷新热区在禁用时也用行内透明底色', () => {
  const source = fs.readFileSync(new URL('../src/components/HomeCardHeader.uvue', import.meta.url), 'utf8');
  const { descriptor } = parse(transformNativeButtons(source));
  const header = parseTemplate(descriptor.template.content).children.find(node => node.type === 1);
  const refresh = header.children.find(node => node.tag === 'button');
  assert.match(refresh.props.find(prop => prop.name === 'style').value.content, /background-color:\s*transparent/);
  assert.equal(refresh.props.find(prop => propName(prop) === 'disabled').exp.content, 'loading || disabled');
});

test('App 工程转换嵌套组件按钮并保留点击、禁用和无障碍属性', () => {
  const source = `<script setup lang="ts">const busy = false</script>
    <template><button :disabled="busy" aria-label="新增" @click.stop="save"><AppIcon /><text>新增</text></button><button @click="back">返回</button></template>`;
  const result = transformNativeButtons(source);
  assert.equal(parse(result).errors.length, 0);
  assert.match(result, /<AioNativeButton :disabled="busy" aria-label="新增" @click\.stop="save">/);
  assert.match(result, /<AppIcon \/><text>新增<\/text><\/AioNativeButton>/);
  assert.match(result, /<button @click="back">返回<\/button>/);
  assert.equal(transformNativeButtons(result), result);
});

test('原生自定义按钮在禁用或加载时不能触发业务点击，正常点击保留事件', async () => {
  const component = fs.readFileSync(new URL('../src/components/AioNativeButton.uvue', import.meta.url), 'utf8');
  const script = parse(component).descriptor.scriptSetup.content;
  const prefix = `const state = { disabled: false, loading: false }; const events = [];
    const defineProps = () => state, withDefaults = props => props;
    const defineEmits = () => (...args) => events.push(args);`;
  const code = transformSync(prefix + script + '\nexport { state, events, activate }', { loader: 'ts', format: 'esm' }).code;
  const module = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
  const event = { type: 'click' };
  module.state.disabled = true; module.activate(event);
  module.state.disabled = false; module.state.loading = true; module.activate(event);
  assert.equal(module.events.length, 0);
  module.state.loading = false; module.activate(event);
  assert.deepEqual(module.events, [['click', event]]);
});

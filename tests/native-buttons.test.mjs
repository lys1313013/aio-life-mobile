import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { compileString, Logger } from 'sass';
import { parse } from '@vue/compiler-sfc';
import { parse as parseTemplate } from '@vue/compiler-dom';
import { transformNativeButtons } from '../scripts/prepare-native-buttons.mjs';

function visitTemplateElements(check) {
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
        if (descriptor.template) visit(parseTemplate(descriptor.template.content), file, descriptor);
      }
    }
  }
  walk(fileURLToPath(new URL('../src', import.meta.url)));
}

function propName(prop) {
  return prop.name === 'bind' ? prop.arg?.content : prop.name;
}

test('首页卡片保留滚动能力并隐藏微信和 H5 滚动条', () => {
  const home = path.resolve('src/pages/home') + path.sep;
  const missing = [];
  visitTemplateElements((node, file) => {
    if (!file.startsWith(home) || node.tag !== 'scroll-view') return;
    const classes = node.props.find(prop => prop.name === 'class')?.value?.content.split(/\s+/);
    if (classes?.includes('dashboard-scroll')) return; // 整页下拉刷新容器
    // 微信的 show-scrollbar 仅在增强模式下生效。
    const enhanced = node.props.some(prop => prop.name === 'enhanced' && !prop.value);
    const hidden = node.props.some(prop => propName(prop) === 'show-scrollbar' && prop.exp?.content === 'false');
    if (!enhanced || !hidden) missing.push(`${file}:${node.loc.start.line}`);
  });
  assert.deepEqual(missing, []);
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

test('有禁用或加载状态的内置按钮显式保留组件底色', () => {
  const missing = [];
  const backgroundClasses = new WeakMap();
  visitTemplateElements((node, file, descriptor) => {
    if (node.tag !== 'button' || !node.props.some(prop => ['disabled', 'loading'].includes(propName(prop)))) return;
    const style = node.props.find(prop => propName(prop) === 'style');
    if (/\bbackgroundColor\b|\bbackground-color\s*:/.test(style?.value?.content || style?.exp?.content || '')) return;

    if (!backgroundClasses.has(descriptor)) {
      const classes = new Set();
      for (const { content } of descriptor.styles) {
        const scss = content.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|#\{[^}]*\}/g, '');
        for (const [, selectors, declarations] of scss.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
          if (!declarations.includes('@include button-background(') && !declarations.includes('@include tab.surface;')) continue;
          if (declarations.includes('@include tab.surface;')) {
            // 悬浮按钮与底栏共用玻璃背景，检查展开后的实际声明，避免仅凭 mixin 名称放行。
            const { css } = compileString(content, { loadPaths: [path.dirname(file)], logger: Logger.silent });
            const rules = [...css.matchAll(/^([.\w-]+)\s*\{([^{}]*)\}/gm)];
            for (const suffix of ['', '-dark']) {
              const selector = selectors.trim() + suffix;
              assert.ok(rules.some(([, name, body]) => name === selector &&
                /background-color:[^;]+!important;/.test(body)), file + ' ' + selector);
            }
          }
          for (const selector of selectors.split(',')) {
            const className = selector.trim().match(/^\.([\w-]+)$/)?.[1];
            if (className) classes.add(className);
          }
        }
      }
      backgroundClasses.set(descriptor, classes);
    }
    const classes = node.props.find(prop => prop.name === 'class')?.value?.content.split(/\s+/) || [];
    if (!classes.some(name => backgroundClasses.get(descriptor).has(name))) missing.push(`${file}:${node.loc.start.line}`);
  });
  assert.deepEqual(missing, [], '内置按钮必须显式设置行内背景，或使用 button-background、tab.surface 保留组件底色');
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

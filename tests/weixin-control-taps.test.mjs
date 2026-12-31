import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { parse } from '@vue/compiler-dom';
import { parse as parseComponent } from '@vue/compiler-sfc';

const require = createRequire(import.meta.url);
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess');
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js');
const context = initScopedPreContext('mp-weixin', {}, undefined, true).preUVueContext;

// 微信的 catchtouchstart 可能使子节点收不到 tap。检查微信实际保留的模板和完整祖先链。
function controlPath(file, attribute, value, event = 'click') {
  const source = readFileSync(new URL('../src/' + file + '.uvue', import.meta.url), 'utf8');
  const template = parseComponent(source).descriptor.template.content;
  const root = parse(preprocess(template, context, { type: 'html' }));
  const matches = [];
  function walk(node, parents) {
    for (const child of node.children || []) {
      if (child.type !== 1) continue;
      const path = [...parents, child];
      if (attribute === 'tag' ? child.tag === value : child.props.some(p => p.name === attribute && p.value?.content === value)) matches.push(path);
      walk(child, path);
    }
  }
  walk(root, []);
  assert.equal(matches.length, 1, file + ' 缺少唯一的 ' + value);
  const path = matches[0];
  assert.ok(path.at(-1).props.some(p => p.name === 'on' && p.arg?.content === event && p.exp));
  return path;
}

test('微信时迹分类的菜单删除按钮不依赖列表内的确认插槽', () => {
  const trigger = controlPath('pages/categories/index', 'aria-label', '更多分类操作').at(-1);
  assert.equal(trigger.tag, 'button');
  assert.ok(trigger.props.some(p => p.name === 'on' && p.arg?.content === 'click' && p.loc.source.includes('.stop')));
  const path = controlPath('pages/categories/index', 'aria-label', '删除分类');
  assert.ok(!path.some(node => node.tag === 'ConfirmAction'));
});

for (const [file, attribute, value, event] of [
  ['components/PagerTabs', 'tag', 'CategoryTabs', 'change'],
  ['components/CategoryTabs', 'class', 'category-tab'],
  ['pages/goods/wardrobe-outfit', 'class', 'slot'],
  ['components/PhotoViewer', 'class', 'viewer-stage'],
  ['pages/goods/WardrobePhotoCrop', 'label', '重新加载照片'],
  ['pages/relationship/components/GraphStage', 'label', '重试'],
]) {
  test('微信点击可到达 ' + file + ' 的 ' + value, () => {
    const path = controlPath(file, attribute, value, event);
    const touches = path.flatMap(node => node.props)
      .filter(p => p.name === 'on' && ['touchstart', 'touchend'].includes(p.arg?.content));
    for (const touch of touches) assert.doesNotMatch(touch.loc.source, /\.(stop|prevent)\b/);
    // 重试也不能把触摸传给画布，否则重绘时会选中下方的人物。
    if (attribute === 'label') assert.equal(touches.length, 0);
  });
}

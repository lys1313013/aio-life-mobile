import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parse as parseSfc } from '@vue/compiler-sfc';
import { parse as parseTemplate } from '@vue/compiler-dom';
import * as sass from 'sass';
import postcss from 'postcss';
import { bindIOSWindow } from './prepare-ios-window.mjs';
import { transformNativeButtons } from './prepare-native-buttons.mjs';

const require = createRequire(import.meta.url);
const spacing = require('../src/styles/spacing.json');
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess');
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context.js');
const attr = (node, name) => node.props.find(p => p.type === 6 && p.name === name)?.value?.content;
const directive = (node, name) => node.props.find(p => p.type === 7 && p.name === name);
const binding = (node, name) => node.props.find(p => p.name === 'bind' && p.arg?.content === name)?.exp;
const elements = node => node.children.filter(child => child.type === 1);
const classNames = node => (attr(node, 'class') || '').split(/\s+/).filter(Boolean);
const pixels = value => /^\d+(\.\d+)?px$/.test(value) ? parseFloat(value) : 0;
const hasMargin = value => !!value && !/^0(px)?$/.test(value);

// iOS Vapor 不执行宽度媒体查询。用同一份 Sass 断点生成简单类，并按窗口宽度
// 选择当前布局。先合并命中的规则再算 gap，避免换列后继续套用手机的列宽和行距。
function widthRange(query) {
  const range = { min: 0, max: Infinity };
  for (const term of query.split(/\s+and\s+/)) {
    const match = term.match(/^\((min|max)-width:\s*(\d+)px\)$/);
    if (!match) return null;
    range[match[1]] = Number(match[2]);
  }
  return range;
}

function layoutRules(styles, file, native, platform) {
  const rules = new Map();
  const breaks = new Set([0]), queries = new Set();
  let order = 0, width = -1;
  for (const style of styles) {
    const { css } = sass.compileString(native(style.content, 'js'), {
      loadPaths: [path.dirname(file)], logger: sass.Logger.silent,
    });
    const sheet = postcss.parse(native(css, 'js'));
    sheet.walkRules(rule => {
      let range = null;
      if (rule.parent !== sheet) {
        const parent = rule.parent;
        if (platform !== 'app-ios' || parent.parent !== sheet || parent.name !== 'media') return;
        range = widthRange(parent.params);
        if (!range || !parent.nodes.every(n => n.type === 'comment' ||
          (n.type === 'rule' && n.selectors.every(s => /^\.[\w-]+$/.test(s))))) return;
        queries.add(parent.params);
        breaks.add(range.min);
        if (Number.isFinite(range.max)) breaks.add(range.max + 1);
      }
      const layout = {};
      rule.walkDecls(({ prop, value }) => {
        if (prop === 'gap') {
          const [row, column = row] = value.split(/\s+/);
          layout['row-gap'] = row;
          layout['column-gap'] = column;
        } else if (prop === 'margin') {
          const [top, right = top, bottom = top, left = right] = value.split(/\s+/);
          Object.assign(layout, { 'margin-top': top, 'margin-right': right, 'margin-bottom': bottom, 'margin-left': left });
        } else layout[prop] = value;
      });
      for (const selector of rule.selectors) {
        if (!/^\.[\w-]+$/.test(selector)) continue;
        const name = selector.slice(1);
        if (!rules.has(name)) rules.set(name, []);
        rules.get(name).push({ order: order++, layout, range });
      }
    });
  }
  const matches = ({ range }) => !range || (range.min <= width && width <= range.max);
  const resolve = names => Object.assign({}, ...names.flatMap(name => rules.get(name) || [])
    .filter(matches).sort((a, b) => a.order - b.order).map(rule => rule.layout));
  const responsive = name => (rules.get(name) || []).filter(entry => entry.range && matches(entry));
  return { resolve, rules, responsive, queries, breaks: [...breaks].sort((a, b) => a - b),
    select(value) { width = value; } };
}

function analyze(source, file, native, platform) {
  const { descriptor: { template, styles, scriptSetup } } = parseSfc(source);
  if (!template) return null;
  const html = native(template.content, 'html');
  const root = parseTemplate(html, { prefixIdentifiers: true, expressionPlugins: ['typescript'] });
  const sheet = layoutRules(styles, file, native, platform);
  const { resolve, rules } = sheet;
  const gaps = new Set();
  // 每次 @use 都会展开整份公共工具类，模板没有使用的间距工具也无需再输出。
  for (const [name, entries] of rules) {
    if (name.startsWith('ui-') && !html.includes(name) && !scriptSetup?.content.includes(name) && entries.some(({ layout }) =>
      layout['row-gap'] || layout['column-gap'])) gaps.add('.' + name);
  }
  let boxes = new WeakMap();
  const layout = node => {
    if (!boxes.has(node)) boxes.set(node, resolve(classNames(node)));
    return boxes.get(node);
  };
  return { source, template, styles, html, root, resolve, layout, gaps, sheet,
    select(width) { sheet.select(width); boxes = new WeakMap(); } };
}

// 插槽本身没有盒子，留白加在调用方传入的同一组节点上。可选轨道只在对应布尔属性为真时生效。
function collectSlots({ root, layout, gaps }) {
  const slots = new Map();
  function visit(node, condition) {
    const guard = node.type === 1 && directive(node, 'if')?.exp?.content;
    const prop = guard || condition;
    const children = elements(node);
    if (node.type === 1 && children.length === 1 && children[0].tag === 'slot') {
      const box = layout(node);
      if ((box['column-gap'] || box['row-gap']) && (!condition || /^\w+$/.test(condition))) {
        slots.set(attr(children[0], 'name') || 'default', { box, prop: condition });
        for (const name of classNames(node)) gaps.add('.' + name);
      }
    }
    for (const child of children) visit(child, prop);
  }
  visit(root);
  return slots;
}

// 空串表示无前项，true 表示一定有前项，其余为模板中的可见性表达式。
function either(a, b) {
  if (!a || b === 'true') return b;
  if (!b || a === 'true' || a === b) return a;
  return `(${a}) || (${b})`;
}
function both(a, b) {
  if (!a || !b) return '';
  if (a === 'true') return b;
  if (b === 'true' || a === b) return a;
  return `(${a}) && (${b})`;
}
const not = value => value === 'true' ? '' : value ? `!(${value})` : 'true';

// 只读取 :class 中静态可知的类名，保留其原有条件，不在构建时执行页面代码。
function classBindings(node) {
  const classes = binding(node, 'class');
  const result = [];
  // Vue 解析绑定时外包了一对括号，AST 起点比属性值多 1。
  const expression = part => classes.content.slice(part.start - 1, part.end - 1);
  function visit(part, when) {
    if (part?.type === 'StringLiteral') {
      for (const name of part.value.split(/\s+/).filter(Boolean)) result.push({ name, when });
    } else if (part?.type === 'ArrayExpression') {
      for (const item of part.elements) visit(item, when);
    } else if (part?.type === 'ObjectExpression') {
      for (const prop of part.properties) {
        if (prop.type !== 'ObjectProperty' || prop.computed) continue;
        const name = prop.key.value || prop.key.name;
        if (name) result.push({ name, when: both(when, expression(prop.value)) });
      }
    } else if (part?.type === 'ConditionalExpression') {
      const test = expression(part.test);
      visit(part.consequent, both(when, test));
      visit(part.alternate, both(when, not(test)));
    }
  }
  visit(classes?.ast, 'true');
  return result;
}

function transform(component, slots, platform) {
  const { source, template, styles, html, root, resolve, layout } = component;
  const edits = [], additions = new Map(), generated = new Map();
  const indexes = new Map();
  const inFlow = child => !['absolute', 'fixed'].includes(layout(child).position) && child.tag !== 'slot';
  let viewport = 'true';
  function add(node, style, when = 'true') {
    if (!when) return;
    if (!generated.has(style)) generated.set(style, 'aio-native-' + generated.size);
    if (!additions.has(node)) additions.set(node, new Map());
    const list = additions.get(node), name = generated.get(style);
    if (!list.has(name)) list.set(name, new Map());
    const cases = list.get(name);
    cases.set(viewport, either(cases.get(viewport), when));
  }
  function encode(expression, quote = '"') {
    return expression.replaceAll('&', '&amp;').replaceAll(quote, quote === '"' ? '&quot;' : '&#39;');
  }
  function replaceExpression(loc, expression) {
    const text = encode(expression, html[loc.start.offset - 1]);
    edits.push({ start: loc.start.offset, end: loc.end.offset, text });
  }
  function loopIndex(loop) {
    const { index, key, value, source } = loop.forParseResult;
    if (index || key) return (index || key).content;
    if (indexes.has(loop)) return indexes.get(loop);
    const next = 'aioGapIndex' + indexes.size;
    indexes.set(loop, next);
    replaceExpression(loop.exp.loc, `(${value.content}, ${next}) in ${source.content}`);
    return next;
  }

  // 例如列表封面有上下 margin，切成横向书架后会清零，此时恢复容器声明的间距。
  function needsMargin(node, side) {
    let free = hasMargin(layout(node)[side]) ? '' : 'true';
    for (const { name, when } of classBindings(node)) {
      if (!(side in resolve([name]))) continue;
      free = hasMargin(resolve([...classNames(node), name])[side]) ? both(free, not(when)) : either(free, when);
    }
    return free;
  }

  // 相邻分支共用同一前项。template 不产生原生节点，空循环和隐藏项不占位。
  function sequence(children, before, side, opposite, gap, apply) {
    let previous = before, branch = '', visible = '';
    for (const child of children) {
      if (!inFlow(child) || directive(child, 'slot')) continue;
      const box = layout(child);
      const alternate = directive(child, 'else-if') || directive(child, 'else');
      if (!alternate) branch = previous;
      const test = directive(child, 'if') || alternate || directive(child, 'show');
      const loop = directive(child, 'for');
      let present = test?.exp?.content || 'true';
      let prior = branch;
      if (loop?.forParseResult) {
        const list = loop.forParseResult.source.content;
        present = both(present, `((${list})?.length ?? (${list})) > 0`);
        if (prior !== 'true' && !hasMargin(box[opposite])) prior = either(prior, loopIndex(loop) + ' > 0');
      }
      if (child.tag === 'template') {
        const nested = sequence(elements(child), prior, side, opposite, gap, apply);
        // 循环内的局部变量不能在循环后的相邻项中引用。
        if (!loop) present = both(present, nested);
      } else if (!/margin(Top|Left|Right|Bottom)|appGrid/.test(binding(child, 'style')?.content || '')) {
        apply(child, `${side}: ${gap}px`, both(prior, needsMargin(child, side)));
      }
      visible = either(visible, present);
      const free = loop ? (hasMargin(box[opposite]) ? '' : 'true') : needsMargin(child, opposite);
      previous = free === 'true' ? either(previous, present)
        : either(both(previous, not(present)), both(present, free));
    }
    return visible;
  }

  // 换行处无法靠下标判断首列。子项留出右/下边距，容器抵消最后一列和最后一行。
  // 百分比列宽使用扩大后的容器重新均分，保留末行左对齐与宽项的整行布局。
  function wrap(node, box, children, x, y, apply) {
    const right = Number.parseFloat(box['margin-right'] || '0');
    const bottom = Number.parseFloat(box['margin-bottom'] || '0');
    if (!Number.isFinite(right + bottom) || children.some(child => child.tag === 'template'
        || hasMargin(layout(child)['margin-right']) || hasMargin(layout(child)['margin-bottom']))) return false;
    if (box.width && box.width !== '100%' && box.width !== 'auto') return false;
    const columns = size => size?.match(/^calc\(\(100% - [^)]+\)\s*\/\s*(\d+)\)$/)?.[1];
    // 运行时列宽已从 100% 扣除列距。不要扩大百分比参照或再加右边距，否则末列会换行。
    if (x && children.every(child => {
      const style = binding(child, 'style');
      return style && (columns(layout(child).width) || style.ast?.properties?.some(p => p.key?.name === 'width'));
    })) {
      apply(node, `justify-content: space-between; margin-bottom: ${bottom - y}px`);
      if (y) for (const child of children) apply(child, `margin-bottom: ${y}px`);
      return true;
    }
    const width = box.width === '100%' && x ? `; width: calc(100% + ${x}px)` : '';
    apply(node, `margin-right: ${right - x}px; margin-bottom: ${bottom - y}px${width}`);
    for (const child of children) {
      const size = layout(child).width || '';
      const grid = columns(size);
      const limit = size === '100%' || grid ? `; max-width: calc(100% - ${x}px)` : '';
      apply(child, `margin-right: ${x}px; margin-bottom: ${y}px${limit}`);
      if (!grid) continue;
      let full = '';
      for (const { name, when } of classBindings(child)) {
        if (resolve([name]).width === '100%') full = either(full, when);
      }
      apply(child, `width: calc(100% / ${grid} - ${x}px)`, not(full));
    }
    return true;
  }

  function space(node, box, children, condition = 'true') {
    const apply = (child, style, when = 'true') => add(child, style, both(condition, when));
    const x = pixels(box['column-gap']), y = pixels(box['row-gap']);
    const flow = children.filter(inFlow);
    if (!flow.length) return;
    // appGridCell 已排除末行。appGridItem 支持跨列，行距在每个单元格上，
    // 外层还有区块下边距时，只保留两者的差额。间距取自调用参数而非父层的列距。
    const grid = flow.map(child => binding(child, 'style')?.ast);
    if (grid.some(expr => ['appGridCell', 'appLedgerCell'].includes(expr?.callee?.name))) return true;
    if (grid.some(expr => expr?.callee?.name === 'appGridItem')) {
      const token = grid[0]?.arguments?.[1]?.value;
      const bottom = pixels(box['margin-bottom']);
      if (node && bottom && spacing[token] && grid.every(expr =>
        expr?.callee?.name === 'appGridItem' && expr.arguments[1]?.value === token)) {
        apply(node, `margin-bottom: ${Math.max(0, bottom - spacing[token])}px`);
      }
      return true;
    }
    if (!x && !y) {
      // 紧凑模式可把基础类的 gap 清零，此时已由条件分支取消边距。未知单位仍交给编译器。
      const values = [box['row-gap'], box['column-gap']].filter(Boolean);
      return values.length > 0 && values.every(value => /^0(px)?$/.test(value));
    }
    const row = box['flex-direction'] === 'row';
    if (node && row && box['flex-wrap'] === 'wrap' && wrap(node, box, flow, x, y, apply)) return true;
    const gap = row ? x : y;
    if (!gap) return;
    const opposite = row ? 'margin-right' : 'margin-bottom';
    sequence(flow, '', row ? 'margin-left' : 'margin-top', opposite, gap, apply);
    const last = children.at(-1);
    if (last?.tag === 'slot' && flow.length === 1 && !hasMargin(layout(flow[0])[opposite])) {
      apply(flow[0], `${opposite}: ${gap}px`, `!!$slots['${attr(last, 'name') || 'default'}']`);
    }
    return true;
  }

  // Vapor 不继承 view 的文本色。只下传明确绑定的深浅成对前景色，保留文本自身的颜色与状态。
  function foreground(node, box, inherited) {
    const classes = binding(node, 'class')?.content || '';
    if (node.tag === 'text' && inherited && !box.color && !classes && !attr(node, 'style') && !binding(node, 'style')) {
      add(node, 'color: ' + inherited.light);
      add(node, 'color: ' + inherited.dark, inherited.when);
    }
    if (!box.color) return inherited;
    for (const name of classNames(node)) {
      const dark = resolve([name + '-dark']).color;
      if (!dark || resolve([name]).color !== box.color) continue;
      if (classes.includes(`'${name}-dark': isDark`)) return { light: box.color, dark, when: 'isDark' };
      if (classes === `themeClass('${name}')`) return { light: box.color, dark, when: classes };
    }
    return null;
  }
  // 原生端无法按文字基线排列。纯文字行在底部对齐的基础上，按排版角色的行高和字号
  // 补偿小字与大字的行框差。跳过已有定位、间距及可能换行的复杂内容。
  function alignTextRow(children) {
    if (!children.every(child => child.tag === 'text' && inFlow(child) && !binding(child, 'style')
        && !attr(child, 'style') && !hasMargin(layout(child)['margin-bottom']))) return;
    const parts = [];
    for (const child of children) {
      let base = 'true';
      for (const { name, when } of classBindings(child).reverse()) {
        const style = resolve([name]);
        if (!style['font-size'] && !style['line-height']) continue;
        parts.push({ child, style: resolve([...classNames(child), name]), when: both(base, when) });
        base = both(base, not(when));
      }
      parts.push({ child, style: layout(child), when: base });
    }
    const fonts = parts.map(part => ({ ...part, size: pixels(part.style['font-size']), line: pixels(part.style['line-height']) }));
    if (fonts.some(font => !font.size || !font.line)) return;
    const largest = fonts.reduce((a, b) => a.size >= b.size ? a : b);
    for (const { child, size, line, when } of fonts) {
      const offset = Math.min(spacing.tight, (largest.line - largest.size) - (line - size));
      if (size < largest.size && offset > 0) add(child, `margin-bottom: ${offset}px`, when);
    }
  }
  function visit(node, parentColor) {
    if (component.sheet.queries.size) {
      const names = [...classNames(node).map(name => ({ name, when: 'true' })), ...classBindings(node)];
      for (const { name, when } of names) {
        const overrides = component.sheet.responsive(name);
        if (!overrides.length) continue;
        const merged = Object.assign({}, ...overrides.map(rule => rule.layout));
        // 容器间距交给下方的 space() 换算，不能在子项边距之外再叠加 gap。
        const style = Object.entries(merged).filter(([key]) => !key.endsWith('gap'))
          .map(([key, value]) => key + ': ' + value).join('; ');
        if (style) add(node, style, when);
      }
    }
    const box = layout(node);
    const color = foreground(node, box, parentColor);
    const children = elements(node);
    for (const child of children) visit(child, color);
    if (!children.length) return;
    if (box['flex-direction'] === 'row' && box['align-items'] === 'baseline'
        && !pixels(box['row-gap'])) alignTextRow(children);
    // 横向滚动区按内容测量后，未指定宽度的轨道应至少铺满视口。
    // 内容宽于视口时保留整条轨道，已计算总宽的网格和图表继续使用原尺寸。
    if (platform === 'app-android' && node.tag === 'HorizontalScroll' && children.length === 1) {
      const [track] = children;
      const rule = layout(track);
      if (track.tag === 'view' && !rule.width && !rule.flex && !rule['flex-grow']
          && !attr(track, 'style') && !binding(track, 'style')) {
        add(track, 'flex-grow: 1; flex-shrink: 0');
      }
    }
    // 如时间轴的日视图横排、周视图纵排，以及图表的稀疏/密集模式。
    // 布局修饰类按自己的激活条件选择一组间距，避免同时添加两个方向的 margin。
    const names = classNames(node);
    let base = 'true';
    for (const { name, when } of classBindings(node).reverse()) {
      const rule = resolve([name]);
      if (!['row-gap', 'column-gap', 'flex-direction', 'flex-wrap'].some(key => key in rule)) continue;
      const variant = resolve([...names, name]);
      if (space(node, variant, children, both(base, when))) component.gaps.add('.' + name);
      base = both(base, not(when));
    }
    if (space(node, box, children, base)) {
      for (const name of names) component.gaps.add('.' + name);
    }
    for (const [name, { box: slotBox, prop }] of slots.get(node.tag) || []) {
      const when = prop ? binding(node, prop)?.content || (node.props.some(p => p.type === 6 && p.name === prop) ? 'true' : '') : 'true';
      if (!when) continue;
      const group = children.find(c => directive(c, 'slot')?.arg?.content === name);
      if (group) space(null, slotBox, elements(group), when);
      else if (name === 'default') space(null, slotBox, children.filter(c => !directive(c, 'slot')), when);
    }
  }
  const { breaks, queries } = component.sheet;
  const frames = breaks.map((start, index) => {
    const end = breaks[index + 1];
    return both(start ? 'aioWindowWidth >= ' + start : 'true', end ? 'aioWindowWidth < ' + end : 'true');
  });
  for (const [index, start] of breaks.entries()) {
    component.select(start);
    viewport = frames[index];
    for (const node of elements(root)) visit(node, null);
  }
  // 所有宽度共用的间距只生成一个类，不让整棵内容树订阅宽度。
  function condition(cases) {
    if (cases.size === frames.length && new Set(cases.values()).size === 1) return cases.values().next().value;
    return [...cases].reduce((result, [frame, when]) => either(result, both(frame, when)), '');
  }
  if (!additions.size) return source;
  for (const [node, classes] of additions) {
    const existing = binding(node, 'class');
    const values = [...classes].map(([name, cases]) => {
      const when = condition(cases);
      return when === 'true' ? `'${name}'` : `(${when}) ? '${name}' : ''`;
    });
    if (existing) values.push(existing.content);
    const expression = '[' + values.join(', ') + ']';
    if (existing) replaceExpression(existing.loc, expression);
    else {
      // Vapor 按模板中的类顺序合并属性。把补偿类放在静态间距类之后，
      // 否则 ui-section 会覆盖换行网格已扣除末行间距的 margin-bottom。
      const staticClass = node.props.find(prop => prop.type === 6 && prop.name === 'class');
      const start = staticClass?.loc.end.offset ?? node.loc.start.offset + 1 + node.tag.length;
      edits.push({ start, end: start, text: ` :class="${encode(expression)}"` });
    }
  }
  let result = html;
  for (const { start, end, text } of edits.sort((a, b) => b.start - a.start)) {
    result = result.slice(0, start) + text + result.slice(end);
  }
  const css = [...generated].map(([style, name]) => `.${name} { ${style}; }`).join('\n');
  const end = styles.at(-1)?.loc.end.offset;
  const updated = end == null ? source + `\n<style scoped lang="scss">\n${css}\n</style>\n`
    : source.slice(0, end) + '\n' + css + '\n' + source.slice(end);
  let output = updated.slice(0, template.loc.start.offset) + result + updated.slice(template.loc.end.offset);
  if (queries.size) {
    for (const query of queries) component.gaps.add('@media ' + query);
    if (result.includes('aioWindowWidth')) {
      const setup = "\nimport { useIOSWindowWidth } from '@/services/window-resize.ts'\nconst aioWindowWidth = useIOSWindowWidth()\n";
      output = /<script\s+setup\b/.test(output) ? output.replace(/<script\s+setup[^>]*>/, '$&' + setup)
        : '<script setup lang="ts">' + setup + '</script>\n' + output;
    }
  }
  return output;
}

export function prepareNativeComponents(stage, platform = 'app-android') {
  const app = initScopedPreContext('app', {}, platform, true).preUVueContext;
  const native = (text, type) => preprocess(text, app, { type });
  const slots = new Map(), files = new Map(), gaps = {};
  let count = 0, layouts = 0;
  for (const folder of ['components', 'pages']) {
    const directory = path.join(stage, folder);
    for (const entry of fs.readdirSync(directory, { recursive: true })) {
      if (!entry.endsWith('.uvue')) continue;
      const file = path.join(directory, entry);
      const source = fs.readFileSync(file, 'utf8');
      const component = analyze(source, file, native, platform);
      if (component && source.includes('<slot')) {
        const groups = collectSlots(component);
        if (groups.size) slots.set(path.basename(entry, '.uvue'), groups);
      }
      files.set(file, { source, component });
    }
  }
  for (const [file, { source, component }] of files) {
    const layout = component ? transform(component, slots, platform) : source;
    if (component) gaps[path.relative(stage, file).split(path.sep).join('/')] = [...component.gaps];
    if (layout !== source) layouts++;
    const result = transformNativeButtons(layout);
    if (result !== layout) count++;
    if (result !== source) fs.writeFileSync(file, result);
  }
  if (platform === 'app-ios') {
    for (const folder of ['components', 'pages', 'services']) {
      const directory = path.join(stage, folder);
      if (!fs.existsSync(directory)) continue;
      for (const entry of fs.readdirSync(directory, { recursive: true })) {
        if (!/\.(uvue|ts)$/.test(entry)) continue;
        const file = path.join(directory, entry);
        const source = fs.readFileSync(file, 'utf8');
        const result = bindIOSWindow(source, path.relative(stage, file), code => native(code, 'js'));
        if (result !== source) fs.writeFileSync(file, result);
      }
    }
  }
  return { buttons: count, layouts, gaps };
}

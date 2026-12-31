import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { parse } from '@vue/compiler-sfc';

function read(name) {
  return JSON.parse(readFileSync(new URL(`../src/services/icons/${name}.json`, import.meta.url), 'utf8'));
}

test('顶部导航和编辑页使用自绘搜索、通用编辑、调整顺序及 Lucide 线性图标', () => {
  const { icons } = read('catalog.generated');
  const root = new URL('../src/', import.meta.url);
  const timeToolIcons = [];
  for (const file of readdirSync(root, { recursive: true })) {
    if (!file.endsWith('.uvue')) continue;
    const source = readFileSync(new URL(file, root), 'utf8');
    if (!/PageHeader|PageSearch|#headerActions|preview-nav|footprint-nav/.test(source)) continue;
    function check(node, inside, inTimeTools = false) {
      if (!node.tag) return;
      const attrs = Object.fromEntries(node.props.map(prop =>
        [prop.arg?.content || prop.name, prop.value?.content ?? prop.exp?.content ?? true]));
      const navigation = inside || ['PageHeader', 'PageSearch'].includes(node.tag) || attrs.headerActions ||
        /\b(preview-nav|footprint-nav|footprint-add)\b/.test(attrs.class);
      const timeTools = inTimeTools || (file === 'pages/time/TimeTab.uvue' && attrs.class === 'view-tools');
      if (timeTools && node.tag === 'AppIcon') {
        timeToolIcons.push(attrs.name);
        assert.equal(attrs.size, '18');
        assert.equal(attrs.navigation, undefined);
        assert.ok(icons[attrs.name]);
      } else if (navigation && (['AppIcon', 'FilterTrigger'].includes(node.tag) || attrs.icon)) {
        const location = `${file}:${node.loc.start.line}`;
        assert.ok(attrs.navigation, `${location} 缺少 navigation`);
        // 衣橱按当前视图切换按钮名称，两个分支都必须是排序操作。
        const conditional = attrs.label?.match?.(/^\w+\s*\?\s*'([^']+)'\s*:\s*'([^']+)'$/);
        const labels = conditional ? conditional.slice(1) : [attrs.label];
        const isOrder = labels.every(label => /^调整.+顺序$/.test(label) || label === '排序设置');
        for (const name of String(attrs.icon || attrs.name).match(/[\w-]+:[\w-]+/g) || []) {
          assert.notEqual(name, 'lucide:search', location);
          if (isOrder) assert.equal(name, 'aio:list-check', location);
          else if (name === 'aio:edit-square') assert.equal(file, 'pages/goods/wardrobe-outfit.uvue', location);
          else if (name !== 'aio:search') assert.match(name, /^lucide:/, location);
          assert.match(icons[name]?.body || '', /stroke-width=/, `${location} ${name}`);
        }
      }
      for (const child of node.children) check(child, navigation, timeTools);
    }
    for (const node of parse(source).descriptor.template.ast.children) check(node, false);
  }
  assert.deepEqual(timeToolIcons, ['lucide:clock', 'lucide:layout-grid', 'ant-design:filter-outlined']);
});

test('字典排序与导航栏调整顺序共用唯一的右下角单勾图标', () => {
  const { icons } = read('catalog.generated');
  const sortIcon = icons['aio:list-check'];
  assert.ok(sortIcon?.body);
  assert.equal(Object.values(icons).filter(icon => icon.body === sortIcon.body).length, 1);
  assert.equal(icons['lucide:list-ordered'], undefined);
  const admin = readFileSync(new URL('../src/pages/admin/index.uvue', import.meta.url), 'utf8');
  assert.match(admin, /<MobileButton\b[^>]*navigation[^>]*label="排序设置"[^>]*icon="aio:list-check"/);
  const panel = readFileSync(new URL('../src/pages/admin/DictListPanel.uvue', import.meta.url), 'utf8');
  assert.match(panel, /<button\b[^>]*aria-label="排序设置"[^>]*>\s*<AppIcon\b[^>]*name="aio:list-check"/);
});

test('搭配名称和正文编辑操作使用方框细笔，保留动态分类可选的原图标', () => {
  const { icons } = read('catalog.generated');
  const edit = icons['aio:edit-square'];
  assert.equal(edit.width, 24);
  assert.equal(edit.height, 24);
  assert.match(edit.body, /stroke="currentColor" stroke-width="1.45"/);
  // 20px 下边框的直线落在像素中心，避免相邻两列等分笔画。
  assert.ok(edit.body.includes('M12.5 3H5.5A2.5 2.5 0 0 0 3 5.5v13A2.5 2.5 0 0 0 5.5 21h13'));
  assert.ok(icons['ant-design:edit-outlined']);
  const root = new URL('../src/', import.meta.url);
  const outfit = readFileSync(new URL('pages/goods/wardrobe-outfit.uvue', root), 'utf8');
  const rename = outfit.match(/<button\b[^>]*aria-label="修改搭配名称"[^>]*>([\s\S]*?)<\/button>/);
  assert.match(rename?.[1] ?? '', /<AppIcon\b[^>]*name="aio:edit-square"/);
  for (const file of readdirSync(root, { recursive: true })) {
    if (!file.endsWith('.uvue')) continue;
    const source = readFileSync(new URL(file, root), 'utf8');
    assert.doesNotMatch(source, /ant-design:edit-outlined/, file);
  }
});

test('多选入口和选中标记使用已有的 Lucide 图标，页面不再使用方框勾', () => {
  const { icons } = read('catalog.generated');
  for (const name of ['lucide:list-checks', 'lucide:x', 'lucide:circle', 'lucide:circle-check']) {
    assert.ok(icons[name]?.body, name);
  }
  const root = new URL('../src/', import.meta.url);
  for (const file of readdirSync(root, { recursive: true })) {
    if (!file.endsWith('.uvue')) continue;
    const source = readFileSync(new URL(file, root), 'utf8');
    assert.doesNotMatch(source, /ant-design:(?:check-square-(?:outlined|filled)|border-outlined)/, file);
  }
});

test('发布图标目录去重后保留所有图形、覆盖顺序和运动预设', () => {
  const categories = read('category-icons');
  const actions = read('action-icons');
  const business = read('business-icons');
  const catalog = read('catalog.generated');
  assert.deepEqual(catalog.icons, { ...categories.icons, ...actions.icons, ...business.icons });
  assert.deepEqual(catalog.exercisePresets, business.exercisePresets);
  assert.deepEqual(catalog.dictIconPresets, business.dictIconPresets);
  assert.deepEqual(catalog.dictIconPresets.exercise_type.map(item => item.icon), catalog.exercisePresets);
  for (const [type, presets] of Object.entries(catalog.dictIconPresets)) {
    assert.ok(presets.length > 0, type);
    assert.equal(new Set(presets.map(item => item.icon)).size, presets.length, type);
    for (const { icon, label } of presets) {
      assert.ok(catalog.icons[icon]?.body, type + ' ' + icon);
      assert.ok(label.trim(), icon);
    }
  }
  assert.deepEqual(catalog.sources, [...categories.sources, ...actions.sources, ...business.sources]);
  const originals = [categories, actions, business].reduce((size, item) => size + JSON.stringify(item.icons).length, 0);
  assert.ok(originals - JSON.stringify(catalog.icons).length > 50_000, '重复图标应在发布前去除');
  const source = readFileSync(new URL('../src/services/icons/catalog.ts', import.meta.url), 'utf8');
  assert.equal((source.match(/import .* from/g) || []).length, 1, '运行时仅导入合并后的目录');
});

test('纪念日快捷项、常用分类与扩展图形使用唯一的短标识', () => {
  const { icons, anniversaryIcons, anniversaryGlyphs, sources } = read('catalog.generated');
  assert.deepEqual(anniversaryIcons, read('business-icons').anniversaryIcons);
  const { base, groups, library } = anniversaryIcons;
  const presets = base.filter(item => item.quick);
  assert.equal(base.length, 32);
  assert.deepEqual(presets.map(item => item.icon), ['🎁', '🎂', '❤️', '💍', '🏠', '🌱', '✈️', '🔑', '🏆', '🌟']);
  const common = [...base, ...groups.flatMap(group => group.items)];
  const all = [...common, ...library.flatMap(group => group.items)];
  assert.equal(common.length, 192);
  assert.equal(all.length, 1512);
  const calendarIcon = 'ph:calendar-dot-duotone';
  assert.ok(icons[calendarIcon]);
  assert.equal(Object.keys(anniversaryGlyphs).length + base.length + 1, all.length);
  assert.ok(sources.some(item => item.prefix === 'ph' && item.license.spdx === 'MIT'));
  for (const key of ['icon', 'name', 'label']) {
    assert.equal(new Set(all.map(item => item[key])).size, all.length);
  }
  for (const [index, { name, icon, label, color }] of all.entries()) {
    assert.ok(label && icon && icon.length <= 20, name);
    assert.match(color, /^#[0-9a-f]{6}$/i);
    assert.match(name, /^ph:.*-duotone$/);
    const primary = index < base.length || name === calendarIcon;
    assert.equal(!!icons[name], primary, name);
    assert.equal(!!anniversaryGlyphs[name], !primary, name);
    assert.match((icons[name] || anniversaryGlyphs[name]).body, /currentColor/);
  }
});

test('每日状态、纪念日、荣誉、阅读和观影菜单图标均可直接离线着色', () => {
  const { icons } = read('catalog.generated');
  for (const key of ['ph:calendar-dot-duotone', 'lucide:calendar-heart', 'ph:trophy-bold', 'mdi:book-open-page-variant-outline', 'svg:watch-display-play']) {
    assert.match(icons[key].body, /currentColor/, key);
    const size = key.startsWith('ph:') ? 256 : 24;
    assert.equal(icons[key].width, size, key);
    assert.equal(icons[key].height, size, key);
  }
});

test('云闪付支付预设直接使用本地彩色标识，不受分类颜色覆盖', () => {
  const { dictIconPresets, icons } = read('catalog.generated');
  const preset = dictIconPresets.pay_type.find(item => item.label === '云闪付');
  assert.equal(preset?.icon, 'svg:cloud-quickpass');
  const { body } = icons[preset.icon];
  assert.doesNotMatch(body, /currentColor|<image\b/);
  for (const color of ['#de1d23', '#11315e', '#0a6863']) assert.ok(body.includes(color), color);
});

test('财务菜单的圆环、收支钱袋和账单图标可以离线使用菜单颜色', () => {
  const { icons } = read('catalog.generated');
  for (const key of ['tabler:chart-donut-filled', 'svg:finance-sack-plus', 'svg:finance-sack-minus', 'svg:finance-bill-in']) {
    assert.match(icons[key].body, /currentColor/, key);
    assert.equal(icons[key].width, 24, key);
    assert.equal(icons[key].height, 24, key);
  }
  assert.notEqual(icons['svg:finance-sack-plus'].body, icons['svg:finance-sack-minus'].body);
});

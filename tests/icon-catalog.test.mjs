import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

function read(name) {
  return JSON.parse(readFileSync(new URL(`../src/services/icons/${name}.json`, import.meta.url), 'utf8'));
}

test('移动端编辑操作统一使用方框细笔，保留动态分类可选的原图标', () => {
  const { icons } = read('catalog.generated');
  const edit = icons['aio:edit-square'];
  assert.equal(edit.width, 24);
  assert.equal(edit.height, 24);
  assert.match(edit.body, /stroke="currentColor" stroke-width="1.45"/);
  // 20px 下边框的直线落在像素中心，避免相邻两列等分笔画。
  assert.ok(edit.body.includes('M12.5 3H5.5A2.5 2.5 0 0 0 3 5.5v13A2.5 2.5 0 0 0 5.5 21h13'));
  assert.ok(icons['ant-design:edit-outlined']);
  const root = new URL('../src/', import.meta.url);
  for (const file of readdirSync(root, { recursive: true })) {
    if (!file.endsWith('.uvue')) continue;
    const source = readFileSync(new URL(file, root), 'utf8');
    assert.doesNotMatch(source, /ant-design:edit-outlined/, file);
  }
});

test('发布图标目录去重后保留所有图形、覆盖顺序和运动预设', () => {
  const categories = read('category-icons');
  const actions = read('action-icons');
  const business = read('business-icons');
  const catalog = read('catalog.generated');
  assert.deepEqual(catalog.icons, { ...categories.icons, ...actions.icons, ...business.icons });
  assert.deepEqual(catalog.exercisePresets, business.exercisePresets);
  assert.deepEqual(catalog.sources, [...categories.sources, ...actions.sources, ...business.sources]);
  const originals = [categories, actions, business].reduce((size, item) => size + JSON.stringify(item.icons).length, 0);
  assert.ok(originals - JSON.stringify(catalog.icons).length > 50_000, '重复图标应在发布前去除');
  const source = readFileSync(new URL('../src/services/icons/catalog.ts', import.meta.url), 'utf8');
  assert.equal((source.match(/import .* from/g) || []).length, 1, '运行时仅导入合并后的目录');
});

test('纪念日只提供精选图标，其他已存图标保留本地彩色图形', () => {
  const { icons, anniversaryIcons } = read('catalog.generated');
  assert.deepEqual(anniversaryIcons, read('business-icons').anniversaryIcons);
  const { presets, displayOnly } = anniversaryIcons;
  assert.deepEqual(presets.map(item => item.icon), ['🎁', '🎂', '❤️', '💍', '🏠', '🌱', '✈️', '🔑', '🏆', '🌟']);
  assert.equal(new Set(presets.map(item => item.label)).size, presets.length);
  assert.ok(presets.every(item => item.label));
  const all = [...presets, ...displayOnly];
  assert.equal(all.length, 32);
  for (const key of ['icon', 'name']) {
    assert.equal(new Set(all.map(item => item[key])).size, all.length);
  }
  for (const { name } of all) {
    assert.match(name, /^fluent-emoji-flat:/);
    assert.match(icons[name].body, /fill="#/);
  }
});

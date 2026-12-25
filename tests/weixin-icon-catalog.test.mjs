import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';
import { weixinIconCatalog } from '../scripts/weixin-icon-catalog.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const request = './catalog.generated.json';

function catalogModule(project) {
  const plugin = weixinIconCatalog();
  plugin.configResolved({ root: project });
  const dir = path.resolve(project, 'src/services/icons').replaceAll('\\', '/');
  const id = plugin.resolveId(request, dir + '/catalog.ts');
  assert.ok(id);
  assert.equal(plugin.resolveId(request, dir + '/other.ts'), undefined);
  const source = dir + '/catalog.generated.json';
  return {
    source,
    load() {
      const watched = [], assets = [];
      const code = plugin.load.call({ addWatchFile: name => watched.push(name), emitFile: asset => assets.push(asset) }, id);
      assert.deepEqual(watched, [source]);
      // 模拟没有 Node、DOM、TextDecoder 的小程序 JS 环境，记录每组实际还原次数。
      let reads = 0;
      const module = { exports: {} };
      runInNewContext(transformSync(code, { format: 'cjs' }).code, {
        module,
        JSON: { parse(text) { reads++; return JSON.parse(text); } },
      });
      return { code, assets, catalog: module.exports.default, reads: () => reads };
    },
  };
}

test('仅微信小程序构建启用图标压缩', t => {
  const platform = process.env.UNI_PLATFORM;
  t.after(() => {
    if (platform === undefined) delete process.env.UNI_PLATFORM;
    else process.env.UNI_PLATFORM = platform;
  });
  for (const name of ['h5', 'app', 'app-android', 'app-ios', 'mp-weixin']) {
    process.env.UNI_PLATFORM = name;
    assert.equal(weixinIconCatalog().apply(), name === 'mp-weixin');
  }
});

test('微信图标模块按需还原，共享同组结果，完整保留名称顺序、图形、预设及来源', () => {
  const entry = catalogModule(root);
  const original = JSON.parse(readFileSync(entry.source, 'utf8'));
  const { code, assets, catalog, reads } = entry.load();
  assert.ok(Buffer.byteLength(code) < Buffer.byteLength(JSON.stringify(original)) * 0.65);
  const names = Object.keys(catalog.icons);
  assert.deepEqual(names, Object.keys(original.icons));
  assert.equal(reads(), 0);
  const first = catalog.icons[names[0]];
  assert.strictEqual(catalog.icons[names[0]], first);
  assert.deepEqual(catalog.icons[names[1]], original.icons[names[1]]);
  assert.equal(reads(), 1);
  assert.deepEqual(catalog.icons[names.at(-1)], original.icons[names.at(-1)]);
  assert.equal(reads(), 2);
  assert.deepEqual(catalog.sources, original.sources);
  assert.equal(reads(), 3, '来源及许可只在读取时单独还原');
  assert.equal(assets.length, 1);
  assert.equal(assets[0].fileName, 'pages/records/anniversary-glyphs.js');
  assert.equal(Object.keys(catalog.anniversaryGlyphs).length, 0);
  assert.equal(catalog.anniversaryIcons.base.length, 32);
  assert.equal(catalog.anniversaryIcons.groups.length, 0);
  assert.equal(catalog.anniversaryIcons.library.length, 0);
  assert.equal(catalog.isDeferredAnniversaryIcon('🎁'), false);
  assert.equal(catalog.isDeferredAnniversaryIcon('🦊'), false);
  assert.equal(catalog.isDeferredAnniversaryIcon('💟'), true);
  assert.equal(catalog.isDeferredAnniversaryIcon('ph.address-book'), true);
  const module = { exports: {} };
  runInNewContext(assets[0].source, { module });
  catalog.installAnniversaryGlyphs(module.exports);
  assert.equal(reads(), 4, '加载分包只解压选项，图形仍按需还原');
  const extras = Object.keys(original.anniversaryGlyphs);
  assert.deepEqual(Object.keys(catalog.anniversaryGlyphs), extras);
  for (const key of extras.slice(0, 2)) assert.deepEqual(catalog.anniversaryGlyphs[key], original.anniversaryGlyphs[key]);
  assert.equal(reads(), 5, '同一批图形仅解压一次');
  assert.deepEqual(JSON.parse(JSON.stringify(catalog)), original);
});

test('微信图标按 UTF-8 字节分组，单个超大图形不拖累前后小图标', t => {
  const project = mkdtempSync(path.join(root, '.wx-icon-test-'));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const entry = catalogModule(project);
  mkdirSync(path.dirname(entry.source), { recursive: true });
  const icons = Object.fromEntries(Array.from({ length: 20 }, (_, i) => ['small-' + i, { body: String(i) }]));
  icons.large = { body: '图'.repeat(12000) };
  icons.last = { body: '最后' };
  writeFileSync(entry.source, JSON.stringify({ icons }));
  const { catalog, reads } = entry.load();
  assert.deepEqual(Object.keys(catalog.icons), Object.keys(icons));
  assert.equal(reads(), 0);
  assert.deepEqual(catalog.icons['small-0'], icons['small-0']);
  assert.deepEqual(catalog.icons['small-19'], icons['small-19']);
  assert.equal(reads(), 1);
  assert.deepEqual(catalog.icons.last, icons.last);
  assert.equal(reads(), 2);
  assert.deepEqual(catalog.icons.large, icons.large);
  assert.equal(reads(), 3);
});

test('微信增量构建复用模块 ID 时重新压缩最新图标，支持中文和特殊字符', t => {
  const project = mkdtempSync(path.join(root, '.wx-icon-test-'));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const entry = catalogModule(project);
  mkdirSync(path.dirname(entry.source), { recursive: true });
  for (const body of ['<title>测试 ~1 📚</title>', '<path fill="currentColor" d="M0 0"/>']) {
    const icons = { 'aio:test': { body, width: 24, height: 24, left: -2 } };
    writeFileSync(entry.source, JSON.stringify({ icons }));
    assert.deepEqual(entry.load().catalog.icons['aio:test'], icons['aio:test']);
  }
});
